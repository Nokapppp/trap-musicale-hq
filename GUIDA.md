# Trap Musicale HQ – guida di installazione

Tempo: 30–40 minuti, una volta sola. Fai tutto **dall'account Google nokapmerch@gmail.com**: è l'unico che gestisce il team.
Niente di quello che segue tocca NoKap HQ: è un progetto Firebase nuovo, una cartella Drive nuova e un repo nuovo.

---

## 1. Crea il progetto Firebase
1. Vai su **console.firebase.google.com** → **Crea un progetto** → nome `trap-musicale-hq`.
2. Google Analytics: disattivalo. **Crea**.

## 2. Attiva l'accesso
1. Menu a sinistra **Authentication** → **Inizia**.
2. Scheda **Metodo di accesso** → **Google** → **Attiva** → email di supporto: nokapmerch@gmail.com → **Salva**.
3. Sempre lì → **Email/password** → **Attiva** (solo la prima opzione) → **Salva**. Serve a chi non ha Google.
4. Scheda **Impostazioni** → **Domini autorizzati** → **Aggiungi dominio** → `nokapppp.github.io`.

## 3. Crea il database e incolla le regole
1. Menu **Firestore Database** → **Crea database**.
2. Posizione europea (`eur3` o `europe-west`). Modalità: **produzione**.
3. Scheda **Regole**: cancella tutto, incolla il contenuto di `firestore.rules`, **Pubblica**.

## 4. Collega il sito al progetto
1. Ingranaggio in alto a sinistra → **Impostazioni progetto** → in basso **Le tue app** → icona **`</>`** (Web).
2. Nome app `Trap Musicale HQ`, **non** spuntare Firebase Hosting → **Registra app**.
3. Copia il blocco `firebaseConfig` (apiKey, authDomain, projectId…) e mandalo a Claude: lo inserisce in `config.js`.
   Non sono password: è normale che stiano in un file pubblico. La protezione la fanno le regole del passo 3.

## 5. Primo accesso e team
1. Apri https://nokapppp.github.io/trap-musicale-hq/ e **Entra con Google** con nokapmerch.
2. Menu → **Team** → **Aggiungi una persona**: email, nome e ruolo di ogni membro del gruppo.
   Solo tu vedi questo pulsante, e le regole del database rifiutano le modifiche al team fatte da chiunque altro.
3. Gli altri entrano con la loro email: "Entra con Google" se è un account Google, altrimenti "Entra con email" → "Prima volta? Crea la password".

## 6. Media e Drive automatico (caricamento, smistamento, promemoria)
1. Vai su **script.google.com** → **Nuovo progetto** → rinominalo `Trap Musicale HQ – automazioni`.
2. **Impostazioni progetto** (ingranaggio) → spunta **Mostra il file manifest "appsscript.json"**.
3. Torna all'**Editor** e crea tre file con il contenuto della cartella `automazioni/`:
   `appsscript.json` (sostituisci tutto), `drive.gs`, `social.gs` (+ → Script).
4. In cima a `drive.gs` controlla `PROJECT_ID` e `API_KEY` (Claude li compila insieme a `config.js`).
5. In alto scegli la funzione **installa** → **Esegui** → autorizza con nokapmerch (se Google avvisa che l'app non è verificata: **Avanzate → Vai al progetto**).
   Crea in Drive la cartella **Trap Musicale HQ** con *Caricamenti* e le destinazioni 01 Audio … 09 Altro.
6. **Esegui il deployment → Nuovo deployment** → tipo **App web** → Esegui come: **Me** · Chi ha accesso: **Chiunque** → **Esegui il deployment**.
7. **Impostazioni progetto → Proprietà script**: aggiungi `UPLOAD_URL` = URL dell'App web (quello che finisce con `/exec`).
8. Scegli la funzione **collegaSito** → **Esegui**. Da qui la pagina **Media** del sito carica i file su Drive.

Cosa succede da solo:
- i file caricati dal sito arrivano in *Caricamenti* (solo se chi carica è nel team) e ogni 15 minuti finiscono in destinazione → formato;
- dalla pagina **Drive** del sito si cerca in tutta la cartella del gruppo, per nome o per parola dentro il file (anche quelli caricati direttamente su Drive);
- ogni mattina alle 9 ognuno riceve un'email con le sue attività e scadenze dei prossimi giorni (solo se ne ha).

Vuoi che anche gli altri vedano la cartella in Drive? Condividi la cartella **Trap Musicale HQ** con le loro email come Editor.

## 7. Social: profili, link e numeri a mano (subito)
I profili (di partenza **Ufficiale** e **Community**) si scelgono dal Menu o in cima alle pagine Marketing: ognuno ha account, contenuti, campagne e numeri suoi. Si rinominano o se ne aggiungono altri in **Impostazioni**.
Nel sito → **Marketing** → scegli il profilo → Instagram / YouTube / TikTok → **Modifica account, ritmo e regole**: metti @ e link del profilo.
I numeri si possono già inserire a mano o con un CSV.

## 8. Social: export automatico ogni lunedì (facoltativo)
Serve un account Instagram **professionale** (Creator o Business) collegato a una Pagina Facebook, un'app Meta e un'app TikTok del gruppo.
1. **YouTube**: nello script → **Servizi** (+) → aggiungi *YouTube Data API* e *YouTube Analytics API*. Se il canale è di nokapmerch funziona da solo; altrimenti metti `YT_HANDLE` (passo 3).
2. **Meta** (developers.facebook.com) → **Crea app** → caso d'uso *Gestisci messaggi e contenuti su Instagram* → nome `Trap Musicale HQ Social`.
   Aggiungi *Facebook Login for Business* e crea una **Configurazione** con i permessi `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`, `business_management`.
   In Impostazioni → Di base metti come URL privacy `https://nokapppp.github.io/trap-musicale-hq/privacy.html`.
3. **TikTok** (developers.tiktok.com) → **Manage apps → Connect an app** → prodotto *Login Kit* con gli scope `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.list`.
4. Nello script → **Impostazioni progetto → Proprietà script**: `IG_APP_ID`, `IG_APP_SECRET`, `IG_CONFIG_ID`, `TT_CLIENT_KEY`, `TT_CLIENT_SECRET` (valgono per tutti e due i profili).
   Profilo Ufficiale: `IG_USERNAME` (senza @) e, se il canale non è di nokapmerch, `YT_HANDLE`.
   Profilo Community: `IG_USERNAME_COMMUNITY` e `YT_HANDLE_COMMUNITY`.
5. Esegui **indirizzoDiRitorno** e incolla l'indirizzo del log come *Redirect URI* nell'app Meta e nell'app TikTok.
6. Esegui **collegaInstagram** e **collegaTikTok** (Ufficiale), poi **collegaInstagramCommunity** e **collegaTikTokCommunity**: ogni volta apri il link del log ed entra con l'account giusto.
7. Esegui **installaSocial**: da qui gira ogni lunedì alle 00:00 (ora italiana) per tutti i profili. **esportaSocial** lo fa partire subito per provare.

---

## Se qualcosa non va
| Cosa vedi | Cosa fare |
|---|---|
| "Manca la configurazione di Firebase" | `config.js` non ancora compilato (passo 4) |
| "Questo indirizzo non è autorizzato" | passo 2.4: aggiungi `nokapppp.github.io` ai domini autorizzati |
| "Non sei ancora nel team" | Gabriele aggiunge quell'email in Team |
| Da Instagram o TikTok non si entra con Google | aprire il link in Safari o Chrome, oppure "Entra con email" |
| "Drive non è ancora collegato" | passo 6 (installa → deployment → collegaSito) |
| Un file non si carica | supera 35 MB: caricalo direttamente nella cartella Drive |
| Dopo una modifica allo script i caricamenti non vanno | **Gestisci deployment** → modifica → *Nuova versione* (l'indirizzo resta lo stesso) |

Per cambiare chi gestisce il team si modificano sia `config.js` (owner) sia `firestore.rules` e `automazioni/drive.gs` (OWNER), poi si ripubblicano le regole.
