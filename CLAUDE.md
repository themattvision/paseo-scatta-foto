# paseo-scatta-foto

Plugin Paseo. Aggiunge la pillola "Foto" accanto al composer. Al clic apre una fotocamera nel browser, scatti una foto e la mandi all'agente o la allega al messaggio.

## Com'è fatto
- `index.client.tsx` — la pillola (`addComposerPillItem`). Usa `useComposers({agentId})` per l'Allega e due RPC.
- `client/web.ts` — tutta la fotocamera, come overlay nel DOM. Gira SOLO su web (`Platform.OS === "web"`), tutto il DOM via `(globalThis as any)` perché il tsconfig non ha la lib DOM.
- `client/scatto-suono.ts` — lo scatto reflex reale della Banca Suoni (`oggetti-e-tastiera/scatto-reflex.m4a`) incorporato come data URL base64, così suona nel browser senza file esterni.
- `shared/scatto.ts` — due RPC, `inviaFotoRpc` (salva e manda) e `salvaFotoRpc` (salva e torna il percorso).
- `server/scatto.ts` — salva il PNG in `~/File Temporanei Agenti AI/scatta-foto/scatti/`. `inviaFoto` salva e manda all'agente, `salvaFoto` solo salva e torna il path.

## Decisioni di Matteo (24 dic 2026)
- Pannello raccolto al centro, NON a tutto schermo.
- Conto alla rovescia 3-2-1 SPENTO di default, si accende col tasto timer in alto.
- Selettore fotocamera a tendina PIU il tasto per cambiare al volo.
- Allega incolla il PERCORSO del file nel messaggio (come un drag and drop), poi lo manda lui. Invia manda subito.
- Pulsanti con icone, Invia verde sfumato. Scatto tondo bianco in stile fotocamera.

## Trappola principale
Matteo usa PASEO WEB da un suo computer, non l'app desktop del Mac mini (il daemon). Quindi la fotocamera DEVE vivere nel client (getUserMedia nel browser di Matteo). Un primo tentativo lato server con `open <url>` apriva il browser sul Mac mini, non da lui. Niente logica fotocamera sul server.

## Verificare la UI a vista
Aside non apre `file://`. Per screenshottare un mock, servilo su localhost (`python3 -m http.server`) e usa `aside repl` (`openTab`, `page.screenshot`, `--json`, poi decodifica il base64).

## Distribuzione su tutti i computer
Il plugin è nell'elenco condiviso `paseo-setup/plugins.json` (24 dic 2026), quindi si installa da solo su ogni computer di Matteo. L'elenco si rigenera SOLO sul Mac principale (mzmac) con `genera-elenco.py`, che legge i plugin installati lì: perciò il plugin deve restare installato su mzmac, altrimenti un rigenera futuro lo toglie. Per modificarlo e ridistribuirlo: push su `main`, poi su ogni host `aggiorna-da-solo.sh` (Mac/VPS) o il task `Paseo Setup Plugin` (Windows).
