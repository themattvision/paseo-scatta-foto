import { caricaFile, type DaCaricare } from "./carica";
import { caricaCifrato, type Passaggio } from "./passaggio";

// I caricamenti stanno qui e non nei pulsanti, perché Paseo toglie i pulsanti dallo schermo quando si
// cambia chat. Il caricamento continua lo stesso e alla fine scrive i percorsi nella sua chat.
type Corsa = { percento: number | null; sospesa: boolean; fatta: boolean; arrivati: number; tutti: number };
type InCorso = Corsa & { giro: object };

const corse = new Map<string, InCorso>();
const ascoltatori = new Set<() => void>();
const avvisa = () => ascoltatori.forEach((f) => f());

export const leggi = (chiave: string): Corsa | undefined => corse.get(chiave);
export function ascolta(f: () => void) {
  ascoltatori.add(f);
  return () => void ascoltatori.delete(f);
}
export function ferma(chiave: string) {
  corse.delete(chiave);
  avvisa();
}
export function fermaTutte() {
  corse.clear();
  avvisa();
}

/**
 * Carica uno o più file. Uno che fallisce non ferma gli altri, e i percorsi si scrivono tutti alla fine nell'ordine
 * scelto. `errore` riceve quanti erano e quanti sono andati persi, zero e zero se non si è arrivati a sceglierli.
 */
export async function avvia(
  chiave: string,
  p: Passaggio & {
    scegli: () => Promise<DaCaricare[]>;
    carica: Parameters<typeof caricaFile>[1];
    allega: (...paths: string[]) => Promise<void>;
    errore: (e: unknown, tutti: number, persi: number) => void;
  },
) {
  // Una corsa annullata non è più questa, e quello che le resta da fare non tocca il pulsante.
  const giro = {};
  const mia = () => corse.get(chiave)?.giro === giro;
  const segna = (c: Partial<Corsa>) => {
    corse.set(chiave, { percento: null, sospesa: false, fatta: false, arrivati: 0, tutti: 0, ...c, giro });
    avvisa();
  };
  segna({});
  let tutti = 0;
  try {
    const scelti = await p.scegli();
    if (!mia()) return;
    if (!scelti.length) return ferma(chiave);
    tutti = scelti.length;
    const stato = scelti.map(() => ({ percento: 0, sospeso: false }));
    const peso = scelti.reduce((a, s) => a + s.peso, 0);
    const paths: string[] = [];
    const persi: unknown[] = [];
    const tolti: (() => Promise<unknown>)[] = [];
    const mostra = (n: number, percento: number, sospeso = false) => {
      if (!mia()) return;
      stato[n] = { percento, sospeso };
      const somma = scelti.reduce((a, s, i) => a + s.peso * stato[i].percento, 0);
      const arrivati = Object.keys(paths).length;
      segna({ percento: Math.floor(somma / peso), sospesa: stato.some((s) => s.sospeso), arrivati, tutti });
    };

    // Dal collegamento di Paseo passa un file alla volta, altrimenti l'interfaccia del telefono rallenta.
    let coda: Promise<unknown> = Promise.resolve();
    const uno = async (n: number, avanti: () => void) => {
      const file = await scelti[n].prepara();
      if (!mia()) return;
      const avanza = (percento: number, sospeso?: boolean) => mostra(n, percento, sospeso);
      let esito = await caricaCifrato(file, p, avanza, mia, avanti);
      if (!esito) {
        const turno = coda.then(() => caricaFile(file, p.carica, p.butta, avanza, mia));
        coda = turno.catch(() => {});
        esito = await turno;
      }
      if (!mia()) return void p.butta({ id: esito.id, tipo: file.tipo }).catch(() => {});
      paths[n] = esito.path;
      tolti.push(() => p.butta({ id: esito.id, tipo: file.tipo }));
    };
    const lavori: Promise<void>[] = [];
    for (let n = 0; n < tutti && mia(); n++) {
      await new Promise<void>((avanti) => {
        const lavoro = uno(n, avanti)
          .catch((e) => void persi.push(e))
          .then(() => {
            mostra(n, 100);
            avanti();
          });
        lavori.push(lavoro);
      });
    }
    await Promise.all(lavori);
    // Annullato: si tolgono anche quelli già arrivati, che nel messaggio non finiranno.
    if (!mia()) return tolti.forEach((togli) => void togli().catch(() => {}));
    const arrivati = paths.filter(Boolean);
    if (arrivati.length) await p.allega(...arrivati);
    if (persi.length) {
      ferma(chiave);
      return p.errore(persi[0], tutti, persi.length);
    }
    segna({ percento: 100, fatta: true });
    setTimeout(() => mia() && ferma(chiave), 1500);
  } catch (e) {
    if (!mia()) return;
    ferma(chiave);
    p.errore(e, tutti, tutti);
  }
}
