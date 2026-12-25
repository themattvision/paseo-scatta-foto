import { caricaFile, type Scelto } from "./carica";
import { caricaCifrato, type Passaggio } from "./passaggio";

// I caricamenti stanno qui e non nei pulsanti, perché Paseo toglie i pulsanti dallo schermo quando si
// cambia chat. Il caricamento continua lo stesso e alla fine scrive il percorso nella sua chat.
type Corsa = { percento: number | null; sospesa: boolean; fatta: boolean };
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

export async function avvia(
  chiave: string,
  p: Passaggio & {
    scegli: () => Promise<Scelto | null>;
    carica: Parameters<typeof caricaFile>[1];
    allega: (path: string) => Promise<void>;
    errore: (e: unknown, scelto: boolean) => void;
  },
) {
  // Una corsa annullata non è più questa, e quello che le resta da fare non tocca il pulsante.
  const giro = {};
  const mia = () => corse.get(chiave)?.giro === giro;
  const segna = (c: Corsa) => {
    corse.set(chiave, { ...c, giro });
    avvisa();
  };
  segna({ percento: null, sospesa: false, fatta: false });
  let scelto: Scelto | null = null;
  try {
    scelto = await p.scegli();
    if (!mia()) return;
    if (!scelto) return ferma(chiave);
    const avanza = (percento: number, sospesa = false) => segna({ percento, sospesa, fatta: false });
    const { path } =
      (await caricaCifrato(scelto, p, avanza, mia)) ?? (await caricaFile(scelto, p.carica, p.butta, avanza, mia));
    await p.allega(path);
    segna({ percento: 100, sospesa: false, fatta: true });
    setTimeout(() => mia() && ferma(chiave), 1500);
  } catch (e) {
    if (!mia()) return;
    ferma(chiave);
    p.errore(e, scelto !== null);
  }
}
