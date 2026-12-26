/* =====================================================================
 * REEL DI PROVA → INSTAGRAM UFFICIALE (pubblicazione dal palinsesto)
 * Va nello stesso progetto Apps Script di drive.gs e social.gs.
 *
 * Palinsesto fisso (ora di Roma), REEL_SLOT in drive.gs:
 *   00 Live · 03 Studio · 06 Storie · 09 Backstage · 12 Live · 15 Storie · 18 Live · 21 Ufficiali
 * A ogni slot pubblica il primo reel "pronto" di quel format come reel di prova.
 * Se non c'è, lo slot salta: niente slittamento, niente altro format.
 *
 * Sicurezza dell'account:
 *  - orario con qualche minuto di variazione casuale (3-14 min dopo l'ora), mai alla stessa ora esatta;
 *  - un solo tentativo per slot: se lo slot passa (oltre 50 min) non recupera;
 *  - interruttore nel sito (config/reel): parte SPENTO, lo accende solo Gabriele dalla HQ;
 *  - al primo errore di Instagram (blocco, limite, token, file) la coda va in PAUSA da sola,
 *    con il motivo nel sito e un'email all'owner. Riparte solo quando Gabriele toglie la pausa;
 *  - prima di ogni post controlla la quota API di Instagram: oltre 20 post in 24 ore si ferma.
 *
 * PRIMA CONFIGURAZIONE (solo quando Gabriele dà l'ok)
 * 1. Ricollega IG Ufficiale con il permesso instagram_business_content_publish.
 * 2. Esegui "installaReelPubblica": crea il controllo ogni 5 minuti.
 * 3. Dalla HQ (Marketing → Reel di prova → Palinsesto) accendi la pubblicazione.
 * "disinstallaReelPubblica" toglie il controllo.
 * ===================================================================== */

const REEL_PUB = { FINESTRA_MIN: 50, OFF_MIN: 3, OFF_MAX: 14, MAX_24H: 20, MAX_MB: 48 };

function installaReelPubblica() {
  disinstallaReelPubblica();
  ScriptApp.newTrigger('reelTick').timeBased().everyMinutes(5).create();
  Logger.log('Controllo ogni 5 minuti attivo. La pubblicazione parte solo se la accendi dalla HQ.');
}
function disinstallaReelPubblica() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'reelTick').forEach(t => ScriptApp.deleteTrigger(t));
}

function reelCfg_() {
  const r = UrlFetchApp.fetch(FS_ROOT() + '/config/reel', { headers: auth_(), muteHttpExceptions: true });
  return r.getResponseCode() === 200 ? fromFs_({ mapValue: { fields: JSON.parse(r.getContentText()).fields || {} } }) || {} : {};
}
function reelPausa_(motivo) {
  fsPatch_(FS_ROOT() + '/config/reel', { pausa: true, motivo: String(motivo).slice(0, 300), pausaIl: Date.now() });
  try { MailApp.sendEmail(HQ.OWNER, 'Reel di prova in pausa', 'La pubblicazione automatica si è fermata:\n\n' + motivo + '\n\nControlla "Stato dell\'account" su Instagram, poi togli la pausa dalla HQ:\n' + HQ.SITO + '#reel'); } catch (e) {}
}
// Ora di Roma come {data:'AAAA-MM-GG', h, m}
function romaOra_(d) {
  const s = Utilities.formatDate(d || new Date(), 'Europe/Rome', 'yyyy-MM-dd HH mm').split(' ');
  return { data: s[0], h: Number(s[1]), m: Number(s[2]) };
}
// Minuti di variazione per uno slot: casuali ma fissati la prima volta (stessi a ogni controllo).
function reelOffset_(key) {
  const k = 'REEL_OFF_' + key; let v = prop_(k);
  if (!v) { v = String(REEL_PUB.OFF_MIN + Math.floor(Math.random() * (REEL_PUB.OFF_MAX - REEL_PUB.OFF_MIN + 1))); setProp_(k, v); }
  return Number(v);
}

function reelTick() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return;
  try {
    reelPulisci_();
    const cfg = reelCfg_();
    if (cfg.attivo !== true || cfg.pausa === true) return;
    const t = romaOra_(), slot = REEL_SLOT.find(s => s[0] === t.h);
    if (!slot) return;
    const key = t.data + '_' + String(t.h).padStart(2, '0');
    if (prop_('REEL_DONE_' + key)) return;
    const off = reelOffset_(key);
    if (t.m < off) return;
    if (t.m > REEL_PUB.FINESTRA_MIN) { setProp_('REEL_DONE_' + key, 'saltato: finestra passata'); return; }
    const r = leggiTutto_('reels').filter(x => x.stato === 'pronto' && x.format === slot[1] && x.fileId)
      .sort((a, b) => (a.ordine || 0) - (b.ordine || 0))[0];
    if (!r) { setProp_('REEL_DONE_' + key, 'saltato: nessun ' + slot[1] + ' pronto'); return; }
    PROFILO_ = profili_()[0];
    try {
      const out = reelPubblica_(r, cfg);
      if (out.attesa) return;   // Instagram sta ancora elaborando: si riprende al prossimo controllo
      const id = r.id || reelIdDa_(r);
      fsPatch_(FS_ROOT() + '/reels/' + id, { stato: 'pubblicato', pubblicatoIl: Date.now(), mediaId: out.mediaId, permalink: out.permalink || '', slot: key });
      setProp_('REEL_DONE_' + key, id);
      try { const f = DriveApp.getFileById(r.fileId); f.moveTo(cartella_(reelCartelle_()['Pubblicati'], r.format || 'Altro')); } catch (e) {}
    } catch (e) {
      setProp_('REEL_DONE_' + key, 'errore');
      reelPausa_('Slot ' + key + ', reel ' + (r.testo || r.fileId) + ': ' + e.message);
    }
  } finally { lock.releaseLock(); }
}
// Toglie i promemoria degli slot più vecchi di ieri.
function reelPulisci_() {
  const oggi = romaOra_().data; if (prop_('REEL_PULITO') === oggi) return;
  const ieri = romaOra_(new Date(Date.now() - 864e5)).data, P = PropertiesService.getScriptProperties();
  Object.keys(P.getProperties()).filter(k => /^REEL_(OFF|DONE)_\d{4}-/.test(k) && k.indexOf(oggi) < 0 && k.indexOf(ieri) < 0).forEach(k => P.deleteProperty(k));
  setProp_('REEL_PULITO', oggi);
}
// leggiTutto_ non restituisce l'id del documento: lo ricaviamo dal nome file (id = nome senza estensione).
function reelIdDa_(r) { return reelId_(DriveApp.getFileById(r.fileId).getName().replace(/\.[^.]+$/, '')); }

function igPost_(path, params) {
  const base = sp_('IG_MODE') === 'instagram' ? SOCIAL.IG_GRAPH : SOCIAL.FB_GRAPH;
  const r = UrlFetchApp.fetch(base + path, { method: 'post', muteHttpExceptions: true, payload: Object.assign({}, params, { access_token: sp_('IG_TOKEN') }) });
  const j = JSON.parse(r.getContentText() || '{}');
  if (j.error) throw new Error((j.error.error_user_msg || j.error.message || 'errore') + ' [' + path + ' ' + (j.error.code || '') + ']');
  return j;
}

// Un reel di prova, in 4 passi: contenitore → caricamento del file → attesa elaborazione → pubblicazione.
function reelPubblica_(r, cfg) {
  if (!sp_('IG_TOKEN') || !sp_('IG_USER_ID')) throw new Error('Instagram Ufficiale non collegato');
  const uid = sp_('IG_USER_ID');
  const pend = prop_('REEL_PENDING');   // contenitore già caricato in un controllo precedente
  let cid = pend && pend.split('|')[0] === r.fileId ? pend.split('|')[1] : '';
  if (!cid) {
    const q = igGet_('/' + uid + '/content_publishing_limit', { fields: 'quota_usage' });
    const used = ((q.data || [])[0] || {}).quota_usage || 0;
    if (used >= REEL_PUB.MAX_24H) throw new Error('Già ' + used + ' post via API nelle ultime 24 ore: mi fermo per sicurezza');
    const f = DriveApp.getFileById(r.fileId), size = f.getSize();
    if (size > REEL_PUB.MAX_MB * 1024 * 1024) throw new Error('File troppo grande (' + Math.round(size / 1048576) + ' MB, massimo ' + REEL_PUB.MAX_MB + ')');
    const c = igPost_('/' + uid + '/media', {
      media_type: 'REELS', upload_type: 'resumable', caption: String(r.caption || '').slice(0, 2200),
      trial_params: JSON.stringify({ graduation_strategy: cfg.graduation === 'SS_PERFORMANCE' ? 'SS_PERFORMANCE' : 'MANUAL' })
    });
    cid = c.id;
    const up = UrlFetchApp.fetch(c.uri || ('https://rupload.facebook.com/ig-api-upload/v23.0/' + cid), { method: 'post', muteHttpExceptions: true,
      headers: { Authorization: 'OAuth ' + sp_('IG_TOKEN'), offset: '0', file_size: String(size) }, payload: f.getBlob().getBytes(), contentType: 'application/octet-stream' });
    if (up.getResponseCode() !== 200) throw new Error('Caricamento del video non riuscito ' + up.getResponseCode() + ': ' + up.getContentText().slice(0, 200));
    setProp_('REEL_PENDING', r.fileId + '|' + cid);
  }
  for (let i = 0; i < 18; i++) {   // fino a ~3 minuti in questo controllo
    const s = igGet_('/' + cid, { fields: 'status_code,status' });
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') { setProp_('REEL_PENDING', ''); throw new Error('Instagram non ha accettato il video: ' + (s.status || s.status_code)); }
    if (i === 17) return { attesa: true };
    Utilities.sleep(10000);
  }
  const pub = igPost_('/' + uid + '/media_publish', { creation_id: cid });
  setProp_('REEL_PENDING', '');
  let link = '';
  try { link = igGet_('/' + pub.id, { fields: 'permalink' }).permalink || ''; } catch (e) {}
  return { mediaId: pub.id, permalink: link };
}

/* ---------- prova manuale: 1 reel di prova da un file Drive ----------
 * Incolla l'id del file e la caption, poi esegui "provaReel". Non tocca la coda né il palinsesto. */
const PROVA = { FILE_ID: '', CAPTION: '' };
function provaReel() {
  if (!PROVA.FILE_ID) throw new Error('Manca PROVA.FILE_ID');
  PROFILO_ = profili_()[0];
  let out = reelPubblica_({ fileId: PROVA.FILE_ID, caption: PROVA.CAPTION }, {});
  for (let i = 0; out.attesa && i < 2; i++) out = reelPubblica_({ fileId: PROVA.FILE_ID, caption: PROVA.CAPTION }, {});
  Logger.log(out.attesa ? 'Instagram sta ancora elaborando: riesegui provaReel tra un minuto.' : 'Pubblicato come reel di prova: ' + (out.permalink || out.mediaId));
}
