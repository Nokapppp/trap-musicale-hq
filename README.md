# Trap Musicale HQ

L'HQ del gruppo Trap Musicale: https://nokapppp.github.io/trap-musicale-hq/

- `index.html` – il sito: attività, scadenze, calendario, marketing con profili Ufficiale e Community (Instagram, YouTube, TikTok, campagne), archivio media su Drive, team, impostazioni.
- `config.js` – nome del gruppo, account che gestisce il team e collegamento al progetto Firebase (valori pubblici, non password).
- `firestore.rules` – regole di accesso al database (copia di quelle pubblicate in Firebase). Solo l'owner gestisce il team.
- `automazioni/` – script Google Apps Script: Drive automatico e promemoria (`drive.gs`), export settimanale dei social (`social.gs`), manifest (`appsscript.json`).
- `privacy.html` – informativa richiesta da Meta e TikTok per leggere le statistiche.
- `GUIDA.md` – come si configura tutto, una volta sola.

Pubblicato con GitHub Pages (Settings → Pages → branch main, cartella /). Separato in tutto da NoKap HQ: altro repo, altro progetto Firebase, altra cartella Drive.
