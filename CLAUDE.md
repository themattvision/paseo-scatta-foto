# paseo-scatta-foto

Plugin Paseo. Aggiunge la pillola "Camera" ("Fotocamera" in italiano) accanto al composer. Al clic apre una fotocamera nel browser, scatti una foto o registri un video e lo mandi all'agente o lo alleghi al messaggio.

## Com'è fatto
- `index.client.tsx` — la pillola (`addComposerPillItem`), registrata solo su web. Usa `useComposers({agentId})` per l'Allega e due RPC.
- `client/web.ts` — tutta la fotocamera, come overlay nel DOM. Gira SOLO su web (`Platform.OS === "web"`), tutto il DOM via `(globalThis as any)` perché il tsconfig non ha la lib DOM.
- `client/testi.ts` — tutti i testi, inglese di default e italiano se l'app è in italiano. Mai testi fissi in `web.ts`.
- `client/scatto-suono.ts` — lo scatto reflex reale della Banca Suoni (`oggetti-e-tastiera/scatto-reflex.m4a`) incorporato come data URL base64, così suona nel browser senza file esterni.
- `shared/scatto.ts` — `caricaRpc` (un pezzo di file per volta, 768 KB, torna il percorso) e `inviaRpc` (manda all'agente un file già caricato). Foto e video fanno la stessa strada.
- `server/scatto.ts` — scrive in `~/File Temporanei Agenti AI/scatta-foto/scatti/` come `foto-<id>.png` o `video-<id>.mp4|webm`.

## Video (25 dic 2026)
- `MediaRecorder`, mp4 con AAC dove si può (Chrome da solo mette Opus nell'mp4), altrimenti webm. Massimo due minuti, circa 60 MB.
- Il microfono si chiede solo in modalità Video. Se manca, il video parte senza audio e il pannello lo dice.
- Solo l'anteprima dal vivo è specchiata. Foto e video si salvano dritti, così l'agente legge le scritte (decisione di Matteo, 25 dic 2026).

## Decisioni di Matteo (24 dic 2026)
- Selettore Foto e Video in testata, scatto rosso per il video (25 dic 2026).
- Pannello raccolto al centro, NON a tutto schermo.
- Conto alla rovescia 3-2-1 SPENTO di default, si accende col tasto timer in alto.
- Selettore fotocamera a tendina PIU il tasto per cambiare al volo.
- Allega incolla il PERCORSO del file nel messaggio (come un drag and drop), poi lo manda lui. Invia manda subito.
- Pulsanti con icone, Invia verde sfumato. Scatto tondo bianco in stile fotocamera.

## Trappola principale
Matteo usa PASEO WEB da un suo computer, non l'app desktop del Mac mini (il daemon). Quindi la fotocamera DEVE vivere nel client (getUserMedia nel browser di Matteo). Un primo tentativo lato server con `open <url>` apriva il browser sul Mac mini, non da lui. Niente logica fotocamera sul server.

## Trappola, l'app desktop blocca la fotocamera
SINTOMO nell'app desktop di Paseo la fotocamera non parte (`NotAllowedError`), mentre nel browser funziona. L'app concede solo il microfono (`packages/desktop/src/features/session-permissions.ts` nel repo getpaseo/paseo). Non si aggira da un plugin, quindi il pannello dice di aprire Paseo nel browser.

## Trappola, stream che resta acceso
Chi chiude il pannello mentre il browser chiede il permesso non deve lasciare la fotocamera accesa. Lo garantiscono `chiuso` e `giro` in `web.ts`, non toglierli.

## Verificare la UI a vista
Banco locale con il codice vero (fotocamera finta da canvas più audio, server che usa `server/scatto.ts`), da impacchettare con esbuild e aprire su localhost. Servono clic veri (`getByRole().click()`), con `element.click()` l'audio resta sospeso e il video esce corto e muto.
Aside non apre `file://`. Per screenshottare un mock, servilo su localhost (`python3 -m http.server`) e usa `aside repl` (`openTab`, `page.screenshot`, `--json`, poi decodifica il base64).

## Distribuzione su tutti i computer
Il plugin è nell'elenco condiviso `paseo-setup/plugins.json` (24 dic 2026), quindi si installa da solo su ogni computer di Matteo. L'elenco si rigenera SOLO sul Mac principale (mzmac) con `genera-elenco.py`, che legge i plugin installati lì: perciò il plugin deve restare installato su mzmac, altrimenti un rigenera futuro lo toglie. Per modificarlo e ridistribuirlo: push su `main`, poi su ogni host `aggiorna-da-solo.sh` (Mac/VPS) o il task `Paseo Setup Plugin` (Windows).

## Registro ufficiale dei plugin
Nome pubblico «Instant Photo & Video Uploader» (scelta di Matteo del 25 dicembre 2026), in italiano «Foto e video istantanei». L'identificativo `themattvision/scatta-foto` e l'id `paseo-scatta-foto` NON cambiano, altrimenti si rompono installazioni, link e il comando mostrato nel trailer.

Scheda `themattvision/scatta-foto`, approvata e online dal 25 dicembre 2026 (https://github.com/getpaseo/plugins/pull/7190). Gli screenshot di `media` sono in inglese, quelli italiani in `translations.it`. Il registro fissa un commit, quindi ogni versione nuova va segnalata lì. Il trailer inglese (`assets/trailer-en.mp4`, circa 7 MB) è il primo elemento di `media` con l'indirizzo jsDelivr fissato al commit (TRAPPOLA, GitHub raw serve gli mp4 come `application/octet-stream` e il registro li rifiuta; se cambia il video va cambiato il commit nell'indirizzo), scelta di Matteo del 25 dicembre 2026; l'immagine della scheda resta il primo screenshot. Sorgente del trailer in `File Temporanei Agenti AI/scatta-foto-trailer/proj`.
