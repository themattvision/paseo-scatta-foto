# paseo-scatta-foto

Plugin Paseo. Aggiunge tre pulsanti di sola icona sopra il composer, fotocamera per le foto, videocamera per i video e upload per una foto o un video già pronti. Al clic apre una fotocamera (nel browser quella del plugin, nell'app del telefono quella di sistema), scatti una foto o registri un video e lo mandi all'agente o lo alleghi al messaggio.

## Com'è fatto
- `index.client.tsx` — le tre pillole (un solo `addComposerPillItem`, `label=""` per avere solo l'icona). Su web apre `web.ts`, nell'app del telefono `nativo.ts`. Usa `useComposers({agentId})` per l'Allega e due RPC.
- `client/web.ts` — tutta la fotocamera, come overlay nel DOM. Gira SOLO su web (`Platform.OS === "web"`), tutto il DOM via `(globalThis as any)` perché il tsconfig non ha la lib DOM.
- `client/nativo.ts` — fotocamera e libreria nell'app del telefono, e l'alleggerimento delle foto.
- `client/ponte.tsx` — la schermata delle impostazioni del plugin, quattro passi per collegare un ponte proprio.
- `server/ponte.ts` — l'unico punto che sa quale ponte usare. Prima `~/.config/paseo-scatta-foto/relay.json` (0600, chiave creata qui), altrimenti Scambio di Matteo. Prova il ponte prima di salvarlo.
- `relay/` — il ponte pronto per chiunque, un Worker Cloudflare con pulsante «Deploy to Cloudflare». `RELAY=<indirizzo> RELAY_SECRET=<chiave> node relay/test.mjs` lo prova.
- `client/carica.ts` — l'UNICO caricamento a pezzi, usato da tutti i pulsanti e dal pannello del browser. Annullo ed errori tolgono il file a metà.
- `client/corse.ts` — i caricamenti in corso, tenuti FUORI dai pulsanti perché Paseo smonta i pulsanti quando si cambia chat.
- `prova/riprende.ts` — `npm test`, client e server veri con il collegamento che cade di continuo. Lanciala dopo ogni modifica al caricamento.
- `client/testi.ts` — tutti i testi, inglese di default e italiano se l'app è in italiano. Mai testi fissi in `web.ts`.
- `client/scatto-suono.ts` — lo scatto reflex reale della Banca Suoni (`oggetti-e-tastiera/scatto-reflex.m4a`) incorporato come data URL base64, così suona nel browser senza file esterni.
- `shared/scatto.ts` — `caricaRpc` (un pezzo di file per volta in byte, non base64, con una piccola testata di `impacca` e `spacca`, torna il percorso) e `inviaRpc` (manda all'agente un file già caricato). Foto e video fanno la stessa strada.
- `server/scatto.ts` — ricorda i pezzi già arrivati, così un pezzo rimandato non conta due volte, e toglie da solo i file rimasti a metà da 12 ore. Se il plugin riparte a metà caricamento la memoria si perde e il caricamento va rifatto. Scrive in `~/File Temporanei Agenti AI/scatta-foto/scatti/` come `foto-<id>.png|jpg` o `video-<id>.mp4|webm|mov`.

## Video (25 dic 2026)
- `MediaRecorder`, mp4 con AAC dove si può (Chrome da solo mette Opus nell'mp4), altrimenti webm. Massimo due minuti, circa 60 MB.
- Il microfono si chiede solo in modalità Video. Se manca, il video parte senza audio e il pannello lo dice.
- Solo l'anteprima dal vivo è specchiata. Foto e video si salvano dritti, così l'agente legge le scritte (decisione di Matteo, 25 dic 2026).

## App del telefono (25 dic 2026, richiesta di Matteo)
- I plugin non possono importare moduli nativi, ma l'app Paseo contiene `expo-image-picker` e lo si raggiunge da `globalThis.expo.modules.ExponentImagePicker`. NON è un'API promessa da Paseo. SINTOMO se un aggiornamento dell'app lo toglie, la pillola sparisce dal telefono (`fotocameraNativa()` è falso), sul web continua a funzionare.
- Prima si chiede il permesso, poi si apre la fotocamera, altrimenti iOS rifiuta. Annullare torna null e non è un errore.
- Ogni pulsante chiede alla fotocamera di sistema un solo tipo. Mai chiederli insieme, Android aprirebbe SOLO la foto. Android ignora il limite dei due minuti, per questo c'è il tetto di 200 MB.
- Il file si legge a pezzi dal disco con `globalThis.expo.modules.FileSystem` (`FileSystemFile(uri).open("r")`, `readBytes`), senza tenerlo tutto in memoria.
- Provato in Expo Go 57 sul simulatore (apertura della fotocamera, annulla, foto e video arrivati identici, Rifai, server spento). Il simulatore non ha la lente, lo scatto vero e il video si vedono solo su un telefono. Android mai provato.
- Banco di prova, un progetto Expo con la stessa SDK dell'app Paseo, alias metro di `@getpaseo/plugin/*` verso piccoli sostituti e `launchImageLibraryAsync` al posto della fotocamera.

## Decisioni di Matteo (24 dic 2026)
- NIENTE anteprima per l'upload e per tutti i pulsanti nell'app del telefono (25 dic 2026). Il file si carica subito e il percorso finisce nel messaggio, poi lo manda lui. Il riscontro sta nel pulsante premuto, in due tempi (richiesta del 25 dic 2026, «far capire che c'è una parte di lavoro iniziale»), prima rotella e «Preparo» mentre il telefono prepara il file, poi un cerchio che si riempie con la percentuale, poi una spunta. Il pannello con anteprima resta solo per fotocamera e video nel browser.
- ALLEGGERIRE SENZA RIMPICCIOLIRE (25 dic 2026, «ottimizzare, non ridurre la dimensione»). Foto in JPEG a grandezza piena prima del caricamento, sul telefono con `ExpoImageManipulator` (circa un terzo del peso le JPG, le HEIC da 2,8 a 2,0 MB), nel browser con un canvas a 0,8. Le GIF restano come sono. I video tengono risoluzione e peso, perché iOS a pari risoluzione non li alleggerisce (misure nel commento di `client/nativo.ts`) e browser e Android non li comprimono.
- ANNULLARE UN CARICAMENTO (25 dic 2026). Tocco mentre carica = X, tocco sulla X = spunta rossa di conferma, terzo tocco = annullato. Dopo 3 secondi senza tocchi torna la percentuale. Per questo `onPress` NON ritorna la promise, altrimenti `ComposerPill` si spegne; la rotella la disegna `Rotella`. Il file a metà viene tolto dal computer con `buttaRpc`.
- CARICA ANCHE CON L'APP IN SECONDO PIANO, CIFRATO, PASSANDO DA SCAMBIO (26 dic 2026, scelta di Matteo, «se riusciamo a cifrare si può fare, magari con Scambio»). `client/passaggio.ts` e `server/passaggio.ts`. Il computer crea una chiave AES-256 e firma gli indirizzi, tutto passa dal collegamento cifrato di Paseo. Il telefono cifra (modulo nativo `ExpoCryptoAES`) in pezzi da 16 MB e li dà a iOS con `FileSystemUploadTask`, che è una URLSession in background e lavora ad app congelata. Il computer ritira, decifra, scrive al suo posto con `scrivi` e cancella da Scambio. Scambio (`src/passage.ts` del suo progetto) vede solo dati illeggibili. Vale nell'app del telefono e solo se il computer ha un ponte, quello delle impostazioni o Scambio (oggi Mac mini e Mac di Weero). In ogni altro caso, o a qualunque errore, `caricaCifrato` torna null e si usa `caricaFile`.
  - Misurato sull'iPhone simulato con Scambio vero, video da 28 MB identico in circa 4 secondi dopo la preparazione (linea del Mac di Weero). Il metodo a pezzi, per la sola cifratura in JavaScript a circa 1,7 MB al secondo, ne chiederebbe circa 17 (stima).
  - Se iOS o la persona CHIUDE del tutto Paseo durante il caricamento, quello si perde e i pezzi rimasti si tolgono da soli entro 12 ore.
  - TRAPPOLA DI PROVA, congelare l'app con `kill -STOP` mentre finisce un deposito la fa chiudere da iOS, che la sveglia per avvisarla e non riceve risposta. È un effetto della prova. Si congela con l'app in primo piano, oppure si esce davvero.
- PIÙ FILE INSIEME (26 dic 2026, richiesta di Matteo). Fino a 20 sul telefono, nell'ordine in cui si toccano. Nel pulsante «3/5 60%», i percorsi entrano nel messaggio tutti insieme, uno per riga. Un file sbagliato non ferma gli altri, un avviso dice quanti ne mancano. L'annullo toglie anche quelli già arrivati. Con il ponte il file dopo parte appena iOS ha preso in consegna il precedente, senza aspettare che il computer lo ritiri, altrimenti l'app congelata si fermerebbe al primo. Il metodo a pezzi invece va in fila, uno alla volta. Provato su iPhone simulato e nel browser vero, non ancora con più file sull'iPhone di Matteo.
- PONTE FACOLTATIVO CON SOLUZIONE PRONTA (26 dic 2026, richiesta di Matteo, «rendiamolo opzionale e diamo anche una soluzione»). Senza ponte funziona tutto, ma cambiando app il caricamento si ferma. `relay/` usa Durable Object SQLite e NON R2, perché R2 chiede una carta di credito anche nel piano gratuito. Provato su Cloudflare vero con file da 40 MB identico, poi cancellato. La pagina del pulsante riconosce il progetto e chiede `RELAY_SECRET`, l'installazione fino in fondo da quel pulsante NON è stata provata. Se cambia un percorso o un controllo in `server/passaggio.ts` vanno cambiati insieme `relay/src/index.js` e `src/passage.ts` di Scambio.
- METODO A PEZZI E RIPRESA. `caricaFile` riprova ogni secondo e rimanda solo i pezzi mancanti, col pulsante che mostra rotella e percentuale. Cambiando chat continua e scrive il percorso nel messaggio della sua chat (`client.composers`, che vale anche a chat chiusa). Questo metodo si ferma quando l'app è congelata e riparte al rientro.
- TRAPPOLA, ERRORE FUORVIANTE MENTRE PASEO SI RICOLLEGA (26 dic 2026). SINTOMO «Update the host to use plugin subscriptions and binary plugin RPC» con il computer aggiornato. Vuol dire solo che il collegamento è caduto. È definitivo soltanto `DaemonRpcError`, tutto il resto si riprova.
- TRAPPOLA, APP BLOCCATA MENTRE CARICA (25 dic 2026). SINTOMO durante il caricamento tutta l'app del telefono rallenta e il tocco per annullare arriva dopo secondi o non arriva. CAUSA il collegamento a distanza di Paseo cifra ogni messaggio in JavaScript sullo stesso filo che disegna l'interfaccia, e un pezzo da 768 KB in base64 la fermava ogni volta. RIMEDIO in `client/carica.ts`, pezzi piccoli in byte, dosati sul costo misurato (circa 20 ms l'uno) e una pausa dopo ciascuno. Sul simulatore con la stessa cifratura il blocco peggiore scende da 542 a circa 65 ms, 28 MB passano da 22 a 28 secondi. Per misurare il costo serve `setImmediate`, `setTimeout(0)` su React Native aspetta il fotogramma e falsa la misura. Non ingrandire i pezzi per guadagnare velocità.
- TRAPPOLA iOS: `videoExportPreset: 0` fa chiedere l'accesso a tutta la libreria foto. `quality` sotto 1 non tocca le HEIC.
- TRAPPOLA del banco Expo Go: dopo aver cambiato un file riavvia Metro con `-c`, altrimenti con `CI=1` l'app può usare il codice vecchio.
- Tre pulsanti di SOLA ICONA, senza testo, fotocamera, videocamera e upload (25 dic 2026). L'upload apre la libreria del telefono o la scelta file del browser, più file insieme, massimo 200 MB l'uno. I formati ammessi sono l'elenco chiuso di `shared/scatto.ts`. Il nome resta solo per il mouse e gli screen reader. Nel browser il selettore Foto e Video nel pannello resta.
- Selettore Foto e Video in testata, scatto rosso per il video (25 dic 2026).
- Pannello raccolto al centro, NON a tutto schermo.
- Conto alla rovescia 3-2-1 SPENTO di default, si accende col tasto timer in alto.
- Selettore fotocamera a tendina PIU il tasto per cambiare al volo.
- Allega incolla il PERCORSO del file nel messaggio (come un drag and drop), poi lo manda lui. Invia manda subito.
- Pulsanti con icone, Invia verde sfumato. Scatto tondo bianco in stile fotocamera.

## Trappola principale
Matteo usa PASEO WEB da un suo computer, non l'app desktop del Mac mini (il daemon). Quindi la fotocamera DEVE vivere nel client (getUserMedia nel browser, fotocamera di sistema nell'app del telefono). Un primo tentativo lato server con `open <url>` apriva il browser sul Mac mini, non da lui. Niente logica fotocamera sul server.

## Trappola, l'app desktop blocca la fotocamera
SINTOMO nell'app desktop di Paseo la fotocamera non parte (`NotAllowedError`), mentre nel browser funziona. L'app concede solo il microfono (`packages/desktop/src/features/session-permissions.ts` nel repo getpaseo/paseo). Non si aggira da un plugin, quindi il pannello dice di aprire Paseo nel browser.

## Trappola, stream che resta acceso
Chi chiude il pannello mentre il browser chiede il permesso non deve lasciare la fotocamera accesa. Lo garantiscono `chiuso` e `giro` in `web.ts`, non toglierli.

## Verificare la UI a vista
Banco locale con il codice vero (fotocamera finta da canvas più audio, server che usa `server/scatto.ts`), da impacchettare con esbuild e aprire su localhost. Servono clic veri (`getByRole().click()`), con `element.click()` l'audio resta sospeso e il video esce corto e muto.
Aside non apre `file://`. Per screenshottare un mock, servilo su localhost (`python3 -m http.server`) e usa `aside repl` (`openTab`, `page.screenshot`, `--json`, poi decodifica il base64).

## Distribuzione su tutti i computer
Il plugin è nell'elenco condiviso `paseo-setup/plugins.json` (24 dic 2026), quindi si installa da solo su ogni computer di Matteo. L'elenco si rigenera SOLO sul Mac principale (mzmac) con `genera-elenco.py`, che legge i plugin installati lì: perciò il plugin deve restare installato su mzmac, altrimenti un rigenera futuro lo toglie. Per modificarlo e ridistribuirlo: push su `main`, poi su ogni host `aggiorna-da-solo.sh` (Mac/VPS) o il task `Paseo Setup Plugin` (Windows).

## Trappola, modifiche che spariscono mentre lavori
SINTOMO sul Mac mini il plugin torna alla versione vecchia a metà lavoro (25 dic 2026). È il giro di `paseo-setup` ogni 30 minuti, che mette in stash ciò che non è committato. Si recupera con `git stash pop`. Fai commit prima di provare la UI.

## Registro ufficiale dei plugin
Nome pubblico «Fast Uploader» in tutte le lingue (scelta di Matteo del 26 dicembre 2026, prima era «Instant Photo & Video Uploader»). Trailer e immagini non mostrano il nome. L'identificativo `themattvision/scatta-foto` e l'id `paseo-scatta-foto` NON cambiano, altrimenti si rompono installazioni, link e il comando mostrato nel trailer.

Scheda `themattvision/scatta-foto`, approvata e online dal 25 dicembre 2026 (https://github.com/getpaseo/plugins/pull/7190). Gli screenshot di `media` sono in inglese, quelli italiani in `translations.it`. Il registro fissa un commit, quindi ogni versione nuova va segnalata lì con una issue (il validatore rifiuta comandi di installazione dentro `OVERVIEW.md`). Il trailer inglese (`assets/trailer-en.mp4`, circa 9 MB) è il primo elemento di `media` con l'indirizzo jsDelivr fissato al commit (TRAPPOLA, GitHub raw serve gli mp4 come `application/octet-stream` e il registro li rifiuta; se cambia il video va cambiato il commit nell'indirizzo), scelta di Matteo del 25 dicembre 2026; l'immagine della scheda resta il primo screenshot. Sorgente del trailer in `File Temporanei Agenti AI/scatta-foto-trailer/proj`.
