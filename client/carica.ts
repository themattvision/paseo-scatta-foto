import { Platform } from "react-native";
import { type Butta, impacca, type TipoFile } from "../shared/scatto";
import type { Chiave } from "./testi";

/** Un file scelto o appena scattato, non ancora caricato. */
export type Scelto = { uri: string; tipo: TipoFile };

const g = globalThis as any;
const MASSIMO = 200 * 1024 * 1024;
const KB = 1024;
// Paseo cifra ogni messaggio in JavaScript, sullo stesso filo che muove l'interfaccia del telefono: pezzi
// da 768 KB la bloccavano per secondi. Il pezzo si adatta finché spedirlo costa meno di questi
// millisecondi, poi l'interfaccia ha almeno un fotogramma tutto suo.
const COSTO = 20;
const PEZZO_MINIMO = 16 * KB;
const PEZZO_MASSIMO = 512 * KB;
const IN_VOLO = 1024 * KB; // byte spediti e non ancora confermati, oltre si aspetta

const aspetta = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
// Riparte appena finita la cifratura. Sul telefono setTimeout aspetta il fotogramma dopo e falserebbe la misura.
const subitoDopo = () => new Promise<void>((ok) => (g.setImmediate ?? setTimeout)(ok));

/** Legge il file un pezzo alla volta, senza portarlo intero nella memoria del telefono. */
async function apri(uri: string) {
  if (Platform.OS === "web") {
    const blob = await (await g.fetch(uri)).blob();
    return {
      totale: blob.size as number,
      leggi: async (da: number, quanti: number) => new Uint8Array(await blob.slice(da, da + quanti).arrayBuffer()),
      chiudi: () => {},
    };
  }
  // Modulo dell'app, come il selettore in nativo.ts. I pezzi si leggono in ordine.
  const file = new g.expo.modules.FileSystem.FileSystemFile(uri).open("r");
  return {
    totale: file.size as number,
    leggi: async (_da: number, quanti: number) => file.readBytes(quanti) as Uint8Array,
    chiudi: () => file.close(),
  };
}

/** Un errore già scritto per la persona, da mostrare così com'è. */
export class Avviso extends Error {
  constructor(readonly chiave: Chiave) {
    super(chiave);
  }
}

/** Carica un file sul computer. `avanza` riceve da 0 a 100, `butta` toglie il pezzo già arrivato se ci si ferma. */
export async function caricaFile(
  { uri, tipo }: Scelto,
  carica: (pezzo: Uint8Array) => Promise<{ path: string }>,
  butta: (file: Butta) => Promise<unknown>,
  avanza: (percento: number) => void,
  vivo: () => boolean,
): Promise<{ id: string; path: string }> {
  const file = await apri(uri);
  const { totale } = file;
  const id = Date.now() + "-" + Math.random().toString(36).slice(2, 8).padEnd(6, "0");
  const volo = new Set<Promise<void>>();
  let errore: unknown = null;
  let path = "";
  let inVolo = 0;
  let arrivati = 0;
  let pezzo = 32 * KB;
  const controlla = () => {
    if (errore) throw errore;
    if (!vivo()) throw new Avviso("interrotto");
  };
  try {
    if (!totale) throw new Error("file vuoto");
    if (totale > MASSIMO) throw new Avviso("troppoGrande");
    avanza(0);
    for (let da = 0; da < totale; ) {
      const inizio = Date.now();
      const byte = await file.leggi(da, Math.min(pezzo, totale - da));
      if (!byte.length) throw new Error("file finito prima del previsto");
      const invio = carica(impacca({ id, tipo, da, totale }, byte)).then(
        (r) => {
          path = r.path;
          arrivati += byte.length;
          if (vivo()) avanza(Math.floor((arrivati / totale) * 100));
        },
        (e) => {
          errore ??= e;
        },
      );
      const conto = invio.then(() => {
        inVolo -= byte.length;
        volo.delete(conto);
      });
      volo.add(conto);
      inVolo += byte.length;
      if (da === 0) await conto; // crea il file, gli altri ci scrivono dentro
      else {
        await subitoDopo();
        const costo = Date.now() - inizio;
        const giusto = Math.round(pezzo * Math.min(2, COSTO / Math.max(1, costo)));
        pezzo = Math.min(PEZZO_MASSIMO, Math.max(PEZZO_MINIMO, giusto));
        await aspetta(costo / 2);
      }
      da += byte.length;
      controlla();
      while (inVolo >= IN_VOLO) await Promise.race(volo);
    }
    await Promise.all(volo);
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
