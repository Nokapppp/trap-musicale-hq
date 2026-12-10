/* =====================================================================
 * SOCIAL → TRAP MUSICALE HQ (export automatico ogni lunedì alle 00:00)
 * Va nello STESSO progetto Apps Script di drive.gs (usa le sue funzioni Firestore).
 * Prende i numeri di Instagram, TikTok e YouTube della settimana appena
 * finita (lunedì–domenica) e li scrive nel sito, pagina Marketing:
 *  - grafici settimanali (metrics/settimana_AAAA-MM-GG)
 *  - report completo con post, pubblico e totali (metrics/social_AAAA-MM-GG)
 *
 * PRIMA CONFIGURAZIONE (una volta sola) – vedi GUIDA.md, passo 8
 * 1. Servizi (+ a sinistra): aggiungi "YouTube Data API" e "YouTube Analytics API".
 * 2. Impostazioni progetto → Proprietà script:
 *      IG_APP_ID, IG_APP_SECRET   → app Meta del gruppo → Impostazioni → Di base
 *      IG_CONFIG_ID               → app Meta → Facebook Login for Business → Configurazioni
 *      IG_USERNAME                → account Instagram del gruppo, senza @
 *      TT_CLIENT_KEY, TT_CLIENT_SECRET → app TikTok for Developers (Login Kit)
 *      YT_HANDLE                  → es. @trapmusicale (solo se il canale non è di questo account)
 * 3. Esegui "indirizzoDiRitorno": copia l'indirizzo dal log e incollalo come
 *    Redirect URI nell'app Meta e nell'app TikTok.
 *    Per il profilo Community aggiungi le stesse chiavi con _COMMUNITY in fondo
 *    (IG_USERNAME_COMMUNITY, YT_HANDLE_COMMUNITY).
 * 4. Esegui "collegaInstagram" e "collegaTikTok" (profilo Ufficiale) e poi
 *    "collegaInstagramCommunity" e "collegaTikTokCommunity": apri il link del log
 *    ed entra con l'account giusto. Alla fine compare "Collegato".
 * 5. Esegui "installaSocial": da qui in poi gira da solo ogni lunedì alle 00:00.
 *    "esportaSocial" fa partire l'export subito, per provare.
 * ===================================================================== */

const SOCIAL = {
  FB_GRAPH: 'https://graph.facebook.com/v23.0',
  IG_GRAPH: 'https://graph.instagram.com/v23.0',
  get IG_APP_ID() { return prop_('IG_APP_ID'); },
  get IG_CONFIG_ID() { return prop_('IG_CONFIG_ID'); },
  TT_API: 'https://open.tiktokapis.com/v2',
  MAX_POSTS: 60          // post per piattaforma salvati nel report (i più recenti)
};

/* ---------- installazione ---------- */
function installaSocial() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'esportaSocial').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('esportaSocial').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(0).nearMinute(0).inTimezone('Europe/Rome').create();
  Logger.log('Export social attivo: ogni lunedì alle 00:00 (ora italiana).');
}
function disinstallaSocial() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'esportaSocial').forEach(t => ScriptApp.deleteTrigger(t));
}

function indirizzoDiRitorno() {
  Logger.log('Redirect URI da incollare nelle app Meta e TikTok:\n' + redirectUri_());
}
function redirectUri_() { return 'https://script.google.com/macros/d/' + ScriptApp.getScriptId() + '/usercallback'; }

/* ---------- collegamento account ---------- */
function collegaInstagram() { collegaInstagram_(profili_()[0]); }
function collegaInstagramCommunity() { collegaInstagram_('community'); }
function collegaInstagram_(p) {
  PROFILO_ = p;
  if (!prop_('IG_APP_SECRET')) throw new Error('Manca IG_APP_SECRET nelle Proprietà script.');
  if (prop_('INSTA_APP_ID')) {
    // Accesso diretto con Instagram (account professionale, nessuna Pagina Facebook necessaria).
    if (!prop_('INSTA_APP_SECRET')) throw new Error('Manca INSTA_APP_SECRET nelle Proprietà script.');
    const st = ScriptApp.newStateToken().withMethod('instaCallback_').withArgument('p', p).withTimeout(3600).createToken();
    const u = 'https://www.instagram.com/oauth/authorize?client_id=' + prop_('INSTA_APP_ID') + '&redirect_uri=' + encodeURIComponent(redirectUri_())
      + '&response_type=code&force_reauth=true&scope=' + encodeURIComponent('instagram_business_basic,instagram_business_manage_insights') + '&state=' + encodeURIComponent(st);
    Logger.log('Profilo ' + p + ' – apri questo link ed entra con l\'Instagram @' + sp_('IG_USERNAME') + ':\n' + u);
    return;
  }
  const state = ScriptApp.newStateToken().withMethod('igCallback_').withArgument('p', p).withTimeout(3600).createToken();
  const url = 'https://www.facebook.com/v23.0/dialog/oauth?client_id=' + SOCIAL.IG_APP_ID + '&config_id=' + SOCIAL.IG_CONFIG_ID
    + '&override_default_response_type=true&response_type=code&redirect_uri=' + encodeURIComponent(redirectUri_())
    + '&prompt=login&state=' + encodeURIComponent(state);
  Logger.log('Profilo ' + p + ' – apri questo link, entra e condividi l\'account Instagram @' + sp_('IG_USERNAME') + ':\n' + url);
}
function igCallback_(req) {
  PROFILO_ = String(req.parameter.p || profili_()[0]);
  try {
    const code = String(req.parameter.code || '');
    if (!code) return page_('Instagram non collegato: ' + (req.parameter.error_description || req.parameter.error || 'nessun codice'));
    const r = UrlFetchApp.fetch(SOCIAL.FB_GRAPH + '/oauth/access_token?client_id=' + SOCIAL.IG_APP_ID + '&client_secret=' + encodeURIComponent(prop_('IG_APP_SECRET'))
      + '&redirect_uri=' + encodeURIComponent(redirectUri_()) + '&code=' + encodeURIComponent(code), { muteHttpExceptions: true });
    const j = JSON.parse(r.getContentText() || '{}');
    if (!j.access_token) return page_('Instagram non collegato: ' + r.getContentText().slice(0, 300));
    // Token lungo (60 giorni); poi, se l'Instagram arriva da una Pagina, si usa il token
    // della Pagina, che non scade finché nessuno revoca l'accesso.
    let tok = j.access_token;
    try {
      const lr = JSON.parse(UrlFetchApp.fetch(SOCIAL.FB_GRAPH + '/oauth/access_token?grant_type=fb_exchange_token&client_id=' + SOCIAL.IG_APP_ID
        + '&client_secret=' + encodeURIComponent(prop_('IG_APP_SECRET')) + '&fb_exchange_token=' + encodeURIComponent(tok), { muteHttpExceptions: true }).getContentText() || '{}');
      if (lr.access_token) tok = lr.access_token;
    } catch (e) {}
    const oldTok = sp_('IG_TOKEN'), oldMode = sp_('IG_MODE');
    setSp_('IG_TOKEN', tok); setSp_('IG_MODE', '');   // serve a igGet_ per leggere gli account
    const ripristina = () => { setSp_('IG_TOKEN', oldTok); setSp_('IG_MODE', oldMode); };
    const want = sp_('IG_USERNAME').toLowerCase().replace(/^@/, '');
    let list = [];
    try { list = (igGet_('/me/assigned_instagram_accounts', {}).data || []).map(x => ({ id: x.id })); } catch (e) {}
    const pages = igGet_('/me/accounts', { fields: 'name,access_token,instagram_business_account{id,username}', limit: 100 }).data || [];
    pages.filter(pg => pg.instagram_business_account).forEach(pg => list.push({ id: pg.instagram_business_account.id, username: pg.instagram_business_account.username, pageToken: pg.access_token }));
    if (!list.length) { ripristina(); return page_(pages.length
      ? 'Accesso riuscito. Pagine condivise: ' + pages.map(pg => pg.name).join(', ') + ', ma nessuna ha un Instagram professionale collegato. Collega @' + want + ' a una di queste Pagine e rifai il collegamento.'
      : 'Accesso riuscito, ma nessun Instagram né Pagina Facebook condivisi. Rifai il collegamento e scegli @' + want + ' e la sua Pagina.'); }
    list.forEach(x => { if (!x.username) { try { x.username = igGet_('/' + x.id, { fields: 'username' }).username; } catch (e) {} } });
    ripristina();
    // Ogni account condiviso va nel profilo che ha quel nome utente (qualunque link sia stato usato).
    const fatti = [];
    profili_().forEach(pr => {
      PROFILO_ = pr;
      const w = sp_('IG_USERNAME').toLowerCase().replace(/^@/, '');
      const pk = w && list.find(x => String(x.username || '').toLowerCase() === w);
      if (!pk) return;
      setSp_('IG_TOKEN', pk.pageToken || tok); setSp_('IG_MODE', ''); setSp_('IG_USER_ID', pk.id);
      fatti.push('@' + pk.username + ' (' + pr + ')');
    });
    if (!fatti.length) return page_('Accesso riuscito, ma gli account condivisi (' + list.map(x => '@' + (x.username || x.id)).join(', ') + ') non corrispondono a nessun profilo (atteso @' + want + '). Rifai il collegamento con l\'account giusto.');
    return page_('Instagram collegato: ' + fatti.join(', ') + '. Puoi chiudere questa pagina.');
  } catch (e) { return page_('Errore Instagram: ' + e.message); }
}

function instaCallback_(req) {
  PROFILO_ = String(req.parameter.p || profili_()[0]);
  try {
    const code = String(req.parameter.code || '').replace(/#_$/, '');
    if (!code) return page_('Instagram non collegato: ' + (req.parameter.error_description || req.parameter.error || 'nessun codice'));
    const r = UrlFetchApp.fetch('https://api.instagram.com/oauth/access_token', { method: 'post', muteHttpExceptions: true,
      payload: { client_id: prop_('INSTA_APP_ID'), client_secret: prop_('INSTA_APP_SECRET'), grant_type: 'authorization_code', redirect_uri: redirectUri_(), code: code } });
    const j0 = JSON.parse(r.getContentText() || '{}'); const j = (j0.data && j0.data[0]) || j0;
    if (!j.access_token) return page_('Instagram non collegato: ' + r.getContentText().slice(0, 300));
    let tok = j.access_token;
    const lr = JSON.parse(UrlFetchApp.fetch(SOCIAL.IG_GRAPH.replace(/\/v[\d.]+$/, '') + '/access_token?grant_type=ig_exchange_token&client_secret=' + encodeURIComponent(prop_('INSTA_APP_SECRET'))
      + '&access_token=' + encodeURIComponent(tok), { muteHttpExceptions: true }).getContentText() || '{}');
    if (lr.access_token) tok = lr.access_token;
    setSp_('IG_MODE', 'instagram'); setSp_('IG_TOKEN', tok); setSp_('IG_TOKEN_AT', String(Date.now()));
    const me = igGet_('/me', { fields: 'user_id,username' });
    const want = sp_('IG_USERNAME').toLowerCase().replace(/^@/, '');
    if (want && String(me.username || '').toLowerCase() !== want) { setSp_('IG_TOKEN', ''); return page_('Sei entrato come @' + me.username + ', ma questo profilo è @' + want + '. Esci da Instagram e rifai il collegamento con l\'account giusto.'); }
    setSp_('IG_USER_ID', String(me.user_id || me.id));
    return page_('Instagram (' + PROFILO_ + ') collegato: @' + me.username + '. Puoi chiudere questa pagina.');
  } catch (e) { return page_('Errore Instagram: ' + e.message); }
}
// Il token Instagram dura 60 giorni: lo rinnova ogni settimana durante l'export.
function instaRinnova_() {
  if (sp_('IG_MODE') !== 'instagram' || !sp_('IG_TOKEN')) return;
  if (Date.now() - Number(sp_('IG_TOKEN_AT') || 0) < 24 * 3600 * 1000) return;
  const j = JSON.parse(UrlFetchApp.fetch(SOCIAL.IG_GRAPH.replace(/\/v[\d.]+$/, '') + '/refresh_access_token?grant_type=ig_refresh_token&access_token=' + encodeURIComponent(sp_('IG_TOKEN')), { muteHttpExceptions: true }).getContentText() || '{}');
  if (j.access_token) { setSp_('IG_TOKEN', j.access_token); setSp_('IG_TOKEN_AT', String(Date.now())); }
}

function collegaTikTok() { collegaTikTok_(profili_()[0]); }
function collegaTikTokCommunity() { collegaTikTok_('community'); }
function collegaTikTok_(p) {
  PROFILO_ = p;
  if (!prop_('TT_CLIENT_KEY') || !prop_('TT_CLIENT_SECRET')) throw new Error('Mancano TT_CLIENT_KEY e TT_CLIENT_SECRET nelle Proprietà script.');
  const state = ScriptApp.newStateToken().withMethod('ttCallback_').withArgument('p', p).withTimeout(3600).createToken();
  const url = 'https://www.tiktok.com/v2/auth/authorize/?client_key=' + encodeURIComponent(prop_('TT_CLIENT_KEY'))
    + '&scope=' + encodeURIComponent('user.info.basic,user.info.profile,user.info.stats,video.list')
    + '&response_type=code&redirect_uri=' + encodeURIComponent(redirectUri_()) + '&state=' + encodeURIComponent(state);
  Logger.log('Profilo ' + p + ' – apri questo link ed entra con il TikTok di questo profilo:\n' + url);
}
function ttCallback_(req) {
  PROFILO_ = String(req.parameter.p || profili_()[0]);
  try {
    const code = String(req.parameter.code || '');
    if (!code) return page_('TikTok non collegato: ' + (req.parameter.error_description || req.parameter.error || 'nessun codice'));
    const j = ttToken_({ code: code, grant_type: 'authorization_code', redirect_uri: redirectUri_() });
    const u = ttUser_();
    return page_('TikTok (' + PROFILO_ + ') collegato: ' + (u && (u.username ? '@' + u.username : u.display_name) || 'ok') + '. Puoi chiudere questa pagina.');
  } catch (e) { return page_('Errore TikTok: ' + e.message); }
}
function ttToken_(extra) {
  const payload = Object.assign({ client_key: prop_('TT_CLIENT_KEY'), client_secret: prop_('TT_CLIENT_SECRET') }, extra);
  const r = UrlFetchApp.fetch(SOCIAL.TT_API + '/oauth/token/', { method: 'post', payload: payload, muteHttpExceptions: true,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  const j = JSON.parse(r.getContentText());
  if (!j.access_token) throw new Error('token TikTok: ' + r.getContentText().slice(0, 300));
  setSp_('TT_TOKEN', j.access_token); setSp_('TT_TOKEN_EXP', Date.now() + (j.expires_in || 86400) * 1000 - 60000);
  if (j.refresh_token) setSp_('TT_REFRESH', j.refresh_token);
  return j;
}
function page_(msg) {
  return HtmlService.createHtmlOutput('<div style="font:16px Arial;padding:40px;max-width:520px">' + esc_(msg) + '</div>').setTitle(HQ.NOME + ' HQ · Social');
}

/* ---------- export settimanale ---------- */
function esportaSocial() {
  const errori = [];
  profili_().forEach(p => { PROFILO_ = p; try { esportaProfilo_(); } catch (e) { errori.push(p + ': ' + (e.message || e)); } });
  if (errori.length) throw new Error(errori.join(' | '));
}
function esportaProfilo_() {
  const tz = 'Europe/Rome';
  const now = new Date();
  // settimana appena finita: lunedì scorso 00:00 → oggi 00:00
  const today = new Date(Utilities.formatDate(now, tz, "yyyy-MM-dd'T'00:00:00"));
  const dow = (Number(Utilities.formatDate(now, tz, 'u')) + 6) % 7;          // lun = 0
  const thisMon = new Date(today.getTime() - dow * 864e5);
  const from = new Date(thisMon.getTime() - 7 * 864e5), to = thisMon;
  const period = Utilities.formatDate(from, tz, 'yyyy-MM-dd');
  const prev = leggiReport_('social_' + Utilities.formatDate(new Date(from.getTime() - 7 * 864e5), tz, 'yyyy-MM-dd') + idSuf_());

  const rep = { period: period, from: from.toISOString(), to: to.toISOString(), at: Date.now(), errors: [] };
  const vals = {};
  const tryIt = (name, fn) => { try { rep[name] = fn(); } catch (e) { rep.errors.push(name + ': ' + String(e.message || e).slice(0, 300)); } };

  if (sp_('IG_TOKEN') && sp_('IG_USER_ID')) tryIt('instagram', () => { instaRinnova_(); return instagram_(from, to); });
  if (sp_('TT_REFRESH')) tryIt('tiktok', () => tiktok_(from, to, prev && prev.tiktok));
  tryIt('youtube', () => youtube_(from, to, prev && prev.youtube));

  let views = 0, anyViews = false;
  const ig = rep.instagram, tt = rep.tiktok, yt = rep.youtube;
  if (ig) {
    put_(vals, 'Follower Instagram', ig.account.followers);
    put_(vals, 'IG copertura (sett.)', ig.week.reach);
    put_(vals, 'IG visualizzazioni (sett.)', ig.week.views);
    put_(vals, 'IG interazioni (sett.)', ig.week.total_interactions);
    put_(vals, 'IG visite profilo (sett.)', ig.week.profile_views);
    put_(vals, 'IG nuovi follower (sett.)', ig.week.follows);
    if (typeof ig.week.views === 'number') { views += ig.week.views; anyViews = true; }
  }
  if (tt) {
    put_(vals, 'Follower TikTok', tt.account.followers);
    put_(vals, 'TikTok like totali', tt.account.likes);
    put_(vals, 'TikTok visualizzazioni (sett.)', tt.week.views);
    if (typeof tt.week.views === 'number') { views += tt.week.views; anyViews = true; }
  }
  if (yt) {
    put_(vals, 'Iscritti YouTube', yt.account.subscribers);
    put_(vals, 'YouTube visualizzazioni (sett.)', yt.week.views);
    put_(vals, 'YouTube minuti visti (sett.)', yt.week.minutes);
    if (typeof yt.week.views === 'number') { views += yt.week.views; anyViews = true; }
  }
  if (anyViews) vals['Visualizzazioni social'] = views;

  const base = FS_ROOT() + '/metrics/';
  if (Object.keys(vals).length) {
    const fields = { profile: PROFILO_, scale: 'settimana', period: period, note: 'Export automatico social', byName: 'Export social', updatedAt: Date.now() };
    const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + k)
      .concat(Object.keys(vals).map(k => 'updateMask.fieldPaths=' + encodeURIComponent('values.`' + k.replace(/`/g, '') + '`')));
    const body = toFsFields_(fields); body.values = { mapValue: { fields: toFsFields_(vals) } };
    fsWriteFields_(base + 'settimana_' + period + idSuf_() + '?' + mask.join('&'), body);
  }
  const doc = { profile: PROFILO_, scale: 'social', period: period, updatedAt: Date.now(), byName: 'Export social', report: JSON.stringify(rep) };
  fsWriteFields_(base + 'social_' + period + idSuf_(), toFsFields_(doc));
  Logger.log('Export social ' + PROFILO_ + ' ' + period + ': ' + Object.keys(vals).length + ' metriche' + (rep.errors.length ? ' · problemi: ' + rep.errors.join(' | ') : ''));
  if (rep.errors.length) {
    MailApp.sendEmail({ to: HQ.OWNER, subject: HQ.NOME + ' HQ – export social con problemi (' + PROFILO_ + ', ' + period + ')',
      body: 'L\'export del lunedì è andato, ma qualcosa non ha risposto:\n\n' + rep.errors.join('\n') + '\n\nSe un account risulta scollegato, rifai "collegaInstagram" o "collegaTikTok" nello script.', name: HQ.NOME + ' HQ' });
  }
}
function put_(o, k, v) { if (typeof v === 'number' && isFinite(v)) o[k] = v; }

/* ---------- Instagram (account Creator/Business) ---------- */
function igGet_(path, params) {
  const q = Object.keys(params || {}).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  const r = UrlFetchApp.fetch((sp_('IG_MODE') === 'instagram' ? SOCIAL.IG_GRAPH : SOCIAL.FB_GRAPH) + path + '?' + q + (q ? '&' : '') + 'access_token=' + encodeURIComponent(sp_('IG_TOKEN')), { muteHttpExceptions: true });
  const j = JSON.parse(r.getContentText() || '{}');
  if (j.error) throw new Error((j.error.message || 'errore') + ' [' + path + ']');
  return j;
}
// Più richieste insieme (UrlFetchApp.fetchAll), a blocchi: risultato JSON o null per ognuna.
function igGetAll_(reqs) {
  const base = sp_('IG_MODE') === 'instagram' ? SOCIAL.IG_GRAPH : SOCIAL.FB_GRAPH, tok = encodeURIComponent(sp_('IG_TOKEN'));
  const out = [];
  const N = 8;   // Google limita le chiamate parallele verso lo stesso host
  for (let i = 0; i < reqs.length; i += N) {
    const batch = reqs.slice(i, i + N).map(x => {
      const q = Object.keys(x[1] || {}).map(k => k + '=' + encodeURIComponent(x[1][k])).join('&');
      return { url: base + x[0] + '?' + q + (q ? '&' : '') + 'access_token=' + tok, muteHttpExceptions: true };
    });
    let rs;
    try { rs = UrlFetchApp.fetchAll(batch); } catch (e) { Utilities.sleep(3000); rs = UrlFetchApp.fetchAll(batch); }
    if (i + N < reqs.length) Utilities.sleep(400);
    rs.forEach(r => { try { const j = JSON.parse(r.getContentText() || '{}'); out.push(j.error ? null : j); } catch (e) { out.push(null); } });
  }
  return out;
}
function instagram_(from, to) {
  const ME = '/' + sp_('IG_USER_ID');
  const a = igGet_(ME, { fields: 'username,name,biography,website,followers_count,follows_count,media_count,profile_picture_url' });
  const since = Math.floor(from.getTime() / 1000), until = Math.floor(to.getTime() / 1000);
  const week = {};
  ['reach', 'views', 'accounts_engaged', 'total_interactions', 'likes', 'comments', 'shares', 'saves', 'replies', 'profile_links_taps', 'profile_views', 'website_clicks'].forEach(m => {
    try { const j = igGet_(ME + '/insights', { metric: m, period: 'day', metric_type: 'total_value', since: since, until: until });
      const d = (j.data || [])[0]; if (d && d.total_value) week[m] = Number(d.total_value.value) || 0; } catch (e) {}
  });
  try { const j = igGet_(ME + '/insights', { metric: 'follows_and_unfollows', period: 'day', metric_type: 'total_value', breakdown: 'follow_type', since: since, until: until });
    const res = (((j.data || [])[0] || {}).total_value || {}).breakdowns; const r0 = res && res[0] && res[0].results || [];
    r0.forEach(x => { const t = (x.dimension_values || [])[0]; if (t === 'FOLLOWER') week.follows = x.value; if (t === 'NON_FOLLOWER') week.unfollows = x.value; }); } catch (e) {}
  const audience = {};
  ['city', 'country', 'age', 'gender'].forEach(b => {
    try { const j = igGet_(ME + '/insights', { metric: 'follower_demographics', period: 'lifetime', metric_type: 'total_value', breakdown: b, timeframe: 'this_month' });
      const res = ((((j.data || [])[0] || {}).total_value || {}).breakdowns || [])[0];
      audience[b] = (res && res.results || []).map(x => ({ k: (x.dimension_values || []).join(' '), v: x.value })).sort((p, q) => q.v - p.v).slice(0, 10); } catch (e) {}
  });
  // Ultimi 30 giorni giorno per giorno + ore in cui i follower sono online.
  const daily = {}, nowS = Math.floor(Date.now() / 1000), s30 = nowS - 29 * 86400;
  [['followers', 'follower_count'], ['reach', 'reach']].forEach(([key, met]) => {
    try { const j = igGet_(ME + '/insights', { metric: met, period: 'day', since: s30, until: nowS });
      const d = (j.data || [])[0]; if (d && d.values) daily[key] = d.values.map(v => [String(v.end_time || '').slice(0, 10), Number(v.value) || 0]); } catch (e) {}
  });
  let online = null;
  try { const j = igGet_(ME + '/insights', { metric: 'online_followers', period: 'lifetime', since: nowS - 2 * 86400, until: nowS });
    const vals = ((j.data || [])[0] || {}).values || []; for (let i = vals.length - 1; i >= 0; i--) { if (vals[i].value && Object.keys(vals[i].value).length) { online = vals[i].value; break; } } } catch (e) {}
  const posts = [];
  let next = ME + '/media', params = { fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url', limit: 25 };
  while (next && posts.length < SOCIAL.MAX_POSTS) {
    const j = igGet_(next, params);
    (j.data || []).forEach(p => posts.push(p));
    next = j.paging && j.paging.cursors && j.paging.next ? ME + '/media' : '';
    params = Object.assign({}, params, { after: j.paging && j.paging.cursors && j.paging.cursors.after });
  }
  // Una sola richiesta per post con tutte le metriche adatte al tipo (molto più veloce);
  // se Instagram la rifiuta, si riprova con un gruppo di metriche valide per tutti i tipi.
  const list = posts.slice(0, SOCIAL.MAX_POSTS);
  const metFor = p => p.media_product_type === 'REELS' ? 'views,reach,saved,shares,total_interactions,ig_reels_avg_watch_time'
    : p.media_product_type === 'STORY' ? 'views,reach,shares,total_interactions,profile_visits,follows'
    : 'views,reach,saved,shares,total_interactions,profile_visits,follows';
  const res = igGetAll_(list.map(p => ['/' + p.id + '/insights', { metric: metFor(p) }]));
  const miss = []; res.forEach((r, i) => { if (!r) miss.push(i); });
  if (miss.length) igGetAll_(miss.map(i => ['/' + list[i].id + '/insights', { metric: 'reach,saved,shares,total_interactions' }])).forEach((r, k) => { res[miss[k]] = r; });
  const out = list.map((p, i) => {
    const s = { id: p.id, date: p.timestamp, type: p.media_product_type === 'REELS' ? 'Reel' : p.media_product_type === 'STORY' ? 'Storia' : p.media_type === 'CAROUSEL_ALBUM' ? 'Carosello' : p.media_type === 'VIDEO' ? 'Video' : 'Foto',
      text: String(p.caption || '').slice(0, 220), url: p.permalink, thumb: p.thumbnail_url || (p.media_type === 'IMAGE' ? p.media_url : ''), likes: p.like_count, comments: p.comments_count };
    ((res[i] && res[i].data) || []).forEach(d => {
      try { const m = d.name; const v = d.values ? d.values[0].value : d.total_value && d.total_value.value;
        s[m === 'saved' ? 'saves' : m === 'ig_reels_avg_watch_time' ? 'avg_watch_s' : m] = m === 'ig_reels_avg_watch_time' ? Math.round((v || 0) / 100) / 10 : v; } catch (e) {}
    });
    return s;
  });
  return { account: { username: a.username, name: a.name, bio: a.biography, website: a.website, followers: a.followers_count, following: a.follows_count, posts: a.media_count, picture: a.profile_picture_url },
    week: week, audience: audience, posts: out, daily: daily, online: online };
}

/* ---------- TikTok (anche account personale) ---------- */
function ttAuth_() {
  if (!sp_('TT_TOKEN') || Date.now() > Number(sp_('TT_TOKEN_EXP') || 0)) ttToken_({ grant_type: 'refresh_token', refresh_token: sp_('TT_REFRESH') });
  return { Authorization: 'Bearer ' + sp_('TT_TOKEN') };
}
function ttUser_() {
  const r = UrlFetchApp.fetch(SOCIAL.TT_API + '/user/info/?fields=' + encodeURIComponent('open_id,display_name,username,avatar_url,bio_description,profile_deep_link,is_verified,follower_count,following_count,likes_count,video_count'),
    { headers: ttAuth_(), muteHttpExceptions: true });
  const j = JSON.parse(r.getContentText() || '{}');
  if (j.error && j.error.code && j.error.code !== 'ok') throw new Error(j.error.message || j.error.code);
  return j.data && j.data.user;
}
function tiktok_(from, to, prev) {
  const u = ttUser_();
  const vids = []; let cursor = null, more = true;
  while (more && vids.length < 200) {
    const body = { max_count: 20 }; if (cursor) body.cursor = cursor;
    const r = UrlFetchApp.fetch(SOCIAL.TT_API + '/video/list/?fields=' + encodeURIComponent('id,title,video_description,create_time,cover_image_url,share_url,duration,view_count,like_count,comment_count,share_count'),
      { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), headers: ttAuth_(), muteHttpExceptions: true });
    const j = JSON.parse(r.getContentText() || '{}');
    if (j.error && j.error.code && j.error.code !== 'ok') throw new Error(j.error.message || j.error.code);
    (j.data && j.data.videos || []).forEach(v => vids.push(v));
    more = !!(j.data && j.data.has_more); cursor = j.data && j.data.cursor;
  }
  const totViews = vids.reduce((s, v) => s + (v.view_count || 0), 0);
  const prevViews = prev && prev.account && typeof prev.account.totalViews === 'number' ? prev.account.totalViews : null;
  const week = { views: prevViews != null ? Math.max(0, totViews - prevViews) : null,
    newVideos: vids.filter(v => v.create_time * 1000 >= from.getTime() && v.create_time * 1000 < to.getTime()).length };
  if (prev && prev.account) { week.followers = (u.follower_count || 0) - (prev.account.followers || 0); week.likes = (u.likes_count || 0) - (prev.account.likes || 0); }
  return { account: { username: u.username, name: u.display_name, bio: u.bio_description, link: u.profile_deep_link, followers: u.follower_count, following: u.following_count, likes: u.likes_count, videos: u.video_count, totalViews: totViews, picture: u.avatar_url },
    week: week,
    posts: vids.slice(0, SOCIAL.MAX_POSTS).map(v => ({ id: v.id, date: new Date(v.create_time * 1000).toISOString(), type: 'Video', text: String(v.video_description || v.title || '').slice(0, 220), url: v.share_url, thumb: v.cover_image_url,
      duration_s: v.duration, views: v.view_count, likes: v.like_count, comments: v.comment_count, shares: v.share_count })) };
}

/* ---------- YouTube ---------- */
function youtube_(from, to, prev) {
  let ch = null, mine = false;
  if (PROFILO_ === profili_()[0] && !sp_('YT_HANDLE')) { try { const r = YouTube.Channels.list('id,snippet,statistics,contentDetails', { mine: true }); ch = (r.items || [])[0]; mine = !!ch; } catch (e) {} }
  if (!ch && sp_('YT_HANDLE')) { const r = YouTube.Channels.list('id,snippet,statistics,contentDetails', { forHandle: sp_('YT_HANDLE').replace(/^@?/, '@') }); ch = (r.items || [])[0]; }
  if (!ch) { if (!sp_('YT_HANDLE')) return null; throw new Error('canale YouTube non trovato'); }
  const st = ch.statistics || {};
  const acc = { name: ch.snippet.title, handle: ch.snippet.customUrl, subscribers: Number(st.subscriberCount || 0), views: Number(st.viewCount || 0), videos: Number(st.videoCount || 0), picture: (ch.snippet.thumbnails && ch.snippet.thumbnails.default || {}).url };
  const week = {};
  if (mine) {
    try {
      const fmt = d => Utilities.formatDate(d, 'Europe/Rome', 'yyyy-MM-dd');
      const r = YouTubeAnalytics.Reports.query({ ids: 'channel==MINE', startDate: fmt(from), endDate: fmt(new Date(to.getTime() - 864e5)),
        metrics: 'views,estimatedMinutesWatched,averageViewDuration,likes,comments,shares,subscribersGained,subscribersLost' });
      const h = (r.columnHeaders || []).map(c => c.name), row = (r.rows || [])[0] || [];
      const map = { views: 'views', estimatedMinutesWatched: 'minutes', averageViewDuration: 'avg_view_s', likes: 'likes', comments: 'comments', shares: 'shares', subscribersGained: 'subs_gained', subscribersLost: 'subs_lost' };
      h.forEach((n, i) => week[map[n] || n] = Number(row[i] || 0));
      const g = YouTubeAnalytics.Reports.query({ ids: 'channel==MINE', startDate: fmt(new Date(to.getTime() - 28 * 864e5)), endDate: fmt(new Date(to.getTime() - 864e5)), metrics: 'viewerPercentage', dimensions: 'ageGroup,gender' });
      var audience = { age_gender: (g.rows || []).map(x => ({ k: x[0].replace('age', '') + ' ' + x[1], v: x[2] })).sort((p, q) => q.v - p.v).slice(0, 10) };
      const c = YouTubeAnalytics.Reports.query({ ids: 'channel==MINE', startDate: fmt(new Date(to.getTime() - 28 * 864e5)), endDate: fmt(new Date(to.getTime() - 864e5)), metrics: 'views', dimensions: 'country', sort: '-views', maxResults: 10 });
      audience.country = (c.rows || []).map(x => ({ k: x[0], v: x[1] }));
    } catch (e) { week.note = 'Analytics non disponibili: ' + String(e.message || e).slice(0, 120); }
  } else if (prev && prev.account) {
    week.views = Math.max(0, acc.views - (prev.account.views || 0));
  }
  const vids = [];
  const upl = ch.contentDetails && ch.contentDetails.relatedPlaylists && ch.contentDetails.relatedPlaylists.uploads;
  if (upl) {
    let tok = '';
    do { const r = YouTube.PlaylistItems.list('contentDetails', { playlistId: upl, maxResults: 50, pageToken: tok }); (r.items || []).forEach(i => vids.push(i.contentDetails.videoId)); tok = r.nextPageToken || ''; }
    while (tok && vids.length < SOCIAL.MAX_POSTS);
  }
  const posts = [];
  for (let i = 0; i < vids.length; i += 50) {
    const r = YouTube.Videos.list('snippet,statistics,contentDetails', { id: vids.slice(i, i + 50).join(',') });
    (r.items || []).forEach(v => { const s = v.statistics || {};
      posts.push({ id: v.id, date: v.snippet.publishedAt, type: /PT(\d+S|[0-5]?\dS|1M)$/.test(v.contentDetails.duration) && !/H/.test(v.contentDetails.duration) ? 'Short/Video' : 'Video',
        text: v.snippet.title, url: 'https://youtu.be/' + v.id, thumb: (v.snippet.thumbnails.medium || v.snippet.thumbnails.default || {}).url,
        views: Number(s.viewCount || 0), likes: Number(s.likeCount || 0), comments: Number(s.commentCount || 0) }); });
  }
  return { account: acc, week: week, audience: typeof audience !== 'undefined' ? audience : {}, posts: posts.slice(0, SOCIAL.MAX_POSTS) };
}

/* ---------- profili (Ufficiale, Community…) ---------- */
// I profili si decidono dal sito (Impostazioni → Profili). Il primo usa le chiavi senza suffisso
// (IG_TOKEN, YT_HANDLE…), gli altri lo stesso nome + _NOMEPROFILO (es. IG_USERNAME_COMMUNITY, YT_HANDLE_COMMUNITY).
var PROFILO_ = '', PROFILI_CACHE_ = null;
function profili_() {
  if (PROFILI_CACHE_) return PROFILI_CACHE_;
  PROFILI_CACHE_ = profiliLeggi_();
  return PROFILI_CACHE_;
}
function profiliLeggi_() {
  try {
    const r = UrlFetchApp.fetch(FS_ROOT() + '/config/settings', { headers: auth_(), muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      const L = fromFs_({ mapValue: { fields: JSON.parse(r.getContentText()).fields || {} } }).profiles;
      if (L && L.length) return L.map(slug_);
    }
  } catch (e) {}
  return ['ufficiale', 'community'];
}
function suf_() { return !PROFILO_ || PROFILO_ === profili_()[0] ? '' : '_' + PROFILO_.toUpperCase().replace(/-/g, '_'); }
function idSuf_() { return !PROFILO_ || PROFILO_ === profili_()[0] ? '' : '__' + PROFILO_; }
function sp_(k) { return prop_(k + suf_()); }
function setSp_(k, v) { setProp_(k + suf_(), v); }

/* ---------- Firestore (funzioni in più rispetto a drive.gs) ---------- */
function fsWriteFields_(url, fields) {
  const r = UrlFetchApp.fetch(url, { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: fields }), headers: auth_(), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Scrittura sul sito non riuscita ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
}
function fsVal_(v) { return fromFs_(v); }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function leggiReport_(id) {
  const r = UrlFetchApp.fetch(FS_ROOT() + '/metrics/' + id, { headers: auth_(), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return null;
  try { return JSON.parse(fsVal_(JSON.parse(r.getContentText()).fields.report)); } catch (e) { return null; }
}

/* ---------- Analisi reel per i trial reel ----------
 * Esegui "analisiReel": salva nella cartella Drive dell'HQ un file
 * "analisi-reel-<profilo>.json" con gli ultimi 100 reel e le loro statistiche
 * (visualizzazioni, copertura, tempo di visione, condivisioni, salvataggi,
 * visite al profilo e follower guadagnati quando Instagram li dà),
 * più i follower guadagnati ogni giorno negli ultimi 30 giorni.
 * Serve per capire quali reel fanno seguire chi non ti segue ancora. */
function analisiReel() {
  profili_().forEach(p => { PROFILO_ = p; if (sp_('IG_TOKEN') && sp_('IG_USER_ID')) { instaRinnova_(); analisiReelProfilo_(); } });
}
function analisiReelProfilo_() {
  const ME = '/' + sp_('IG_USER_ID');
  const a = igGet_(ME, { fields: 'username,name,biography,website,followers_count,follows_count,media_count' });
  const media = [];
  let after = '';
  do {
    const prm = { fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url', limit: 50 };
    if (after) prm.after = after;
    const j = igGet_(ME + '/media', prm);
    (j.data || []).forEach(m => media.push(m));
    after = j.paging && j.paging.next && j.paging.cursors ? j.paging.cursors.after : '';
  } while (after && media.length < 150);
  const reels = media.filter(m => m.media_product_type === 'REELS').slice(0, 100);
  const base = 'views,reach,likes,comments,saved,shares,total_interactions,ig_reels_avg_watch_time,ig_reels_video_view_total_time';
  const extra = ['profile_visits', 'follows', 'reels_skip_rate'];
  const res = igGetAll_(reels.map(r => ['/' + r.id + '/insights', { metric: base }]));
  const extraRes = extra.map(m => igGetAll_(reels.map(r => ['/' + r.id + '/insights', { metric: m }])));
  const val = d => d.values ? d.values[0].value : d.total_value && d.total_value.value;
  const out = reels.map((r, i) => {
    const s = { id: r.id, date: r.timestamp, url: r.permalink, caption: String(r.caption || ''), likes: r.like_count, comments: r.comments_count, thumb: r.thumbnail_url };
    const all = ((res[i] && res[i].data) || []).concat(...extraRes.map(x => (x[i] && x[i].data) || []));
    all.forEach(d => { try { s[d.name] = val(d); } catch (e) {} });
    if (s.ig_reels_avg_watch_time != null) s.avg_watch_s = Math.round(s.ig_reels_avg_watch_time / 100) / 10;
    return s;
  });
  const nowS = Math.floor(Date.now() / 1000), daily = {};
  try { const j = igGet_(ME + '/insights', { metric: 'follower_count', period: 'day', since: nowS - 29 * 86400, until: nowS });
    daily.followers = (((j.data || [])[0] || {}).values || []).map(v => [String(v.end_time || '').slice(0, 10), v.value]); } catch (e) { daily.err = String(e.message || e); }
  const doc = { creato: new Date().toISOString(), profilo: PROFILO_, account: a, reel: out, daily: daily };
  const name = 'analisi-reel-' + PROFILO_ + '.json';
  const root = DriveApp.getFolderById(prop_('ROOT_ID'));
  const it = root.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(JSON.stringify(doc, null, 1)); else root.createFile(name, JSON.stringify(doc, null, 1), 'application/json');
  Logger.log('Analisi reel ' + PROFILO_ + ': ' + out.length + ' reel salvati in "' + name + '" nella cartella ' + root.getUrl());
}
