/* Trap Musicale HQ – configurazione
 * 1) "firebase": incolla i valori che Firebase ti dà in
 *    Impostazioni progetto → Le tue app → App web → Configurazione SDK.
 *    Non sono password: possono stare in un file pubblico.
 * 2) "owner": l'unico account che aggiunge, rinomina o toglie persone dal team.
 *    Deve essere lo stesso scritto in firestore.rules.
 */
window.HQ = {
  nome: "Trap Musicale",
  owner: "nokapmerch@gmail.com",
  firebase: {
    apiKey: "INCOLLA_QUI",
    authDomain: "INCOLLA_QUI",
    projectId: "INCOLLA_QUI",
    storageBucket: "INCOLLA_QUI",
    messagingSenderId: "INCOLLA_QUI",
    appId: "INCOLLA_QUI"
  }
};
