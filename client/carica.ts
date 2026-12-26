import { Platform } from "react-native";
import { type Butta, impacca, MASSIMO, type TipoFile } from "../shared/scatto";
import type { Chiave } from "./testi";

/** Un file pronto da caricare. */
export type Scelto = { uri: string; tipo: TipoFile };
/** Un file scelto o appena scattato. Si prepara solo quando tocca a lui, così venti foto non pesano tutte insieme. */
export type DaCaricare = { peso: number; prepara: () => Promise<Scelto> };

const g = globalThis as any;
const KB = 1024;
// Paseo cifra ogni messaggio in JavaScript, sullo stesso filo che muove l'interfaccia del telefono: pezzi
// da 768 KB la bloccavano per secondi. Il pezzo si adatta finché spedirlo costa meno di questi
// millisecondi, poi l'interfaccia ha almeno un fotogramma tutto suo.
const COSTO = 20;
const PEZZO_MINIMO = 16 * KB;
const PEZZO_MASSIMO = 512 * KB;
const IN_VOLO = 1024 * KB; // byte spediti e non ancora confermati, oltre si aspetta
export const RIPROVA = 1000; // ogni quanto si riprova quando il collegamento è caduto

export const aspetta = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
// Riparte appena finita la cifratura. Sul telefono setTimeout aspetta il fotogramma dopo e falserebbe la misura.
const subitoDopo = () => new Promise<void>((ok) => (g.setImmediate ?? setTimeout)(ok));

/** Legge il file un pezzo alla volta, senza portarlo intero nella memoria del telefono. */
export async function apri(uri: string) {
  if (Platform.OS === "web") {
    const blob = await (await g.fetch(uri)).blob();
    return {
      totale: blob.size as number,
      leggi: async (da: number, quanti: number) => new Uint8Array(await blob.slice(da, da + quanti).arrayBuffer()),
      chiudi: () => {},
    };
  }
  // Modulo dell'app, come il selettore in nativo.ts.
  const file = new g.expo.modules.FileSystem.FileSystemFile(uri).open("r");
  return {
    totale: file.size as number,
    leggi: async (da: number, quanti: number) => {
      file.offset = da;
      return file.readBytes(quanti) as Uint8Array;
    },
    chiudi: () => file.close(),
  };
}

export const nuovoId = () => Date.now() + "-" + Math.random().toString(36).slice(2, 8).padEnd(6, "0");

/** Un errore già scritto per la persona, da mostrare così com'è. */
export class Avviso extends Error {
  constructor(readonly chiave: Chiave) {
    super(chiave);
  }
}

/**
 * È definitivo solo un errore risposto dal computer. Tutto il resto è il collegamento caduto e si riprova, anche
 * «Update the host to use plugin subscriptions», che Paseo dà per qualche istante mentre si ricollega.
 */
export const definitivo = (e: any) => e?.name === "DaemonRpcError";

/**
 * Carica un file sul computer. `avanza` riceve da 0 a 100 e se il caricamento è sospeso, `butta` toglie il
 * pezzo già arrivato se ci si ferma. Se il collegamento cade aspetta e riprende da dov'era: iOS congela l'app
 * pochi secondi dopo che si passa a un'altra, e al ritorno i pezzi rimasti per strada si rimandano.
 */
export async function caricaFile(
  { uri, tipo }: Scelto,
  carica: (pezzo: Uint8Array) => Promise<{ path: string }>,
  butta: (file: Butta) => Promise<unknown>,
  avanza: (percento: number, sospeso?: boolean) => void,
  vivo: () => boolean,
): Promise<{ id: string; path: string }> {
  const file = await apri(uri);
  const { totale } = file;
  const id = nuovoId();
  const volo = new Set<Promise<void>>();
  const daRifare: { da: number; quanti: number }[] = [];
  let errore: unknown = null;
  let sospeso = false;
  let path = "";
  let inVolo = 0;
  let arrivati = 0;
  let prossimo = 0;
  let pezzo = 32 * KB;
  const controlla = () => {
    if (errore) throw errore;
    if (!vivo()) throw new Error("annullato");
  };
  const mostra = () => {
    if (vivo()) avanza(Math.floor((arrivati / totale) * 100), sospeso);
  };
  const spedisci = (da: number, byte: Uint8Array) => {
    const quanti = byte.length;
    inVolo += quanti;
    const conto: Promise<void> = carica(impacca({ id, tipo, da, totale }, byte))
      .then(
        (r) => {
          path = r.path;
          arrivati += quanti;
          sospeso = false;
          mostra();
        },
        (e) => {
          if (definitivo(e)) return void (errore ??= e);
          daRifare.push({ da, quanti });
          sospeso = true;
          mostra();
        },
      )
      .then(() => {
        inVolo -= quanti;
        volo.delete(conto);
      });
    volo.add(conto);
    return conto;
  };
  try {
    if (!totale) throw new Error("file vuoto");
    if (totale > MASSIMO) throw new Avviso("troppoGrande");
    mostra();
    while (arrivati < totale) {
      if (sospeso) await aspetta(RIPROVA);
      controlla();
      if (inVolo >= IN_VOLO || (prossimo >= totale && !daRifare.length)) {
        if (volo.size) await Promise.race(volo);
        continue;
      }
      const inizio = Date.now();
      const { da, quanti } = daRifare.shift() ?? { da: prossimo, quanti: Math.min(pezzo, totale - prossimo) };
      const byte = await file.leggi(da, quanti);
      if (byte.length !== quanti) throw new Error("file finito prima del previsto");
      if (da === prossimo) prossimo += quanti;
      // Il primo pezzo crea il file. Da sospeso uno alla volta, finché uno non passa.
      if (da === 0 || sospeso) {
        await spedisci(da, byte);
        continue;
      }
      void spedisci(da, byte);
      await subitoDopo();
      // Il tetto serve se l'app è stata congelata proprio qui: il tempo passato altrove non è un costo.
      const costo = Math.min(200, Date.now() - inizio);
      const giusto = Math.round(pezzo * Math.min(2, COSTO / Math.max(1, costo)));
      pezzo = Math.min(PEZZO_MASSIMO, Math.max(PEZZO_MINIMO, giusto));
      await aspetta(costo / 2);
    }
    controlla();
    return { id, path };
  } catch (e) {
    // Annullato o caduto a metà: sul computer non deve restare un file rotto.
    void butta({ id, tipo }).catch(() => {});
    throw e;
  } finally {
    file.chiudi();
  }
}
