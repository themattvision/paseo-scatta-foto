import { Platform } from "react-native";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { type apriRpc, type Butta, FETTA, MASSIMO, type ritiraRpc, taglia } from "../shared/scatto";
import { apri, aspetta, definitivo, nuovoId, RIPROVA, type Scelto } from "./carica";

// Il caricamento che continua anche con l'app in secondo piano (il perché sta in shared/scatto.ts). I pezzi cifrati li
// spedisce iOS, non l'app: `FileSystemUploadTask` usa una URLSession in background, che lavora anche ad app congelata.
export type Passaggio = {
  apri: (p: RpcInput<typeof apriRpc>) => Promise<RpcOutput<typeof apriRpc>>;
  ritira: (p: RpcInput<typeof ritiraRpc>) => Promise<RpcOutput<typeof ritiraRpc>>;
  butta: (file: Butta) => Promise<unknown>;
};

const g = globalThis as any;
const TENTATIVI = 4;
// Il deposito è quasi tutto il lavoro, il resto è il computer che ritira.
const DEPOSITO = 0.9;

/**
 * Torna null se da qui non si può passare o qualcosa va storto, e si carica con `caricaFile`. `consegnato` avvisa
 * quando iOS ha in mano tutti i pezzi: da lì può partire il file dopo, e va avanti anche lui ad app chiusa.
 */
export async function caricaCifrato(
  { uri, tipo }: Scelto,
  p: Passaggio,
  avanza: (percento: number) => void,
  vivo: () => boolean,
  consegnato: () => void = () => {},
): Promise<{ id: string; path: string } | null> {
  const { FileSystem: fs, ExpoCryptoAES: aes } = g.expo?.modules ?? {};
  if (Platform.OS === "web" || !fs?.FileSystemUploadTask || !aes?.encryptAsync) return null;
  const id = nuovoId();
  const file = await apri(uri);
  const spedizioni = new Set<any>();
  const temporanei: any[] = [];
  let finito = false;
  const controlla = () => {
    if (finito || !vivo()) throw new Error("annullato");
  };
  // Annullare deve fermare subito anche iOS, che altrimenti continuerebbe per conto suo.
  const guardia = setInterval(() => vivo() || spedizioni.forEach((s) => s.cancel()), 300);
  try {
    const { totale } = file;
    if (!totale || totale > MASSIMO) return null; // lo spiega caricaFile
    const passaggio = await p.apri({ id, tipo, totale });
    if (!passaggio) return null;
    const chiave = await aes.EncryptionKey.import(passaggio.chiave, "base64");
    const pezzi = taglia(totale);
    const spediti = pezzi.map(() => 0);
    const ritirati = pezzi.map(() => 0);
    const somma = (n: number[]) => n.reduce((a, b) => a + b, 0) / totale;
    const mostra = () => {
      if (vivo() && !finito) avanza(Math.floor(100 * (DEPOSITO * somma(spediti) + (1 - DEPOSITO) * somma(ritirati))));
    };

    const cifra = async (n: number) => {
      const { da, quanti } = pezzi[n];
      const cifrato = new fs.FileSystemFile(`${uri}.${id}.${n}`);
      temporanei.push(cifrato);
      cifrato.create({ overwrite: true });
      const uscita = cifrato.open("w");
      try {
        for (let qui = da; qui < da + quanti; qui += FETTA) {
          controlla();
          const chiaro = await file.leggi(qui, Math.min(FETTA, da + quanti - qui));
          // Dentro le opzioni i byte vanno in base64. La posizione impedisce di scambiare le fette.
          const sigillo = await aes.encryptAsync(chiaro, chiave, { additionalData: btoa(String(qui)) });
          uscita.writeBytes(await sigillo.combined());
          sigillo.release?.();
        }
      } finally {
        uscita.close();
      }
      return cifrato;
    };

    const spedisci = async (n: number, cifrato: any) => {
      for (let giro = 1; ; giro++) {
        controlla();
        const spedizione = new fs.FileSystemUploadTask();
        spedizioni.add(spedizione);
        const ascolta = spedizione.addListener("progress", (e: { bytesSent: number; totalBytes: number }) => {
          spediti[n] = (pezzi[n].quanti * e.bytesSent) / Math.max(1, e.totalBytes);
          mostra();
        });
        try {
          const r = await spedizione.start(passaggio.indirizzi[n], cifrato, { httpMethod: "PUT" });
          if (r.status === 201) break;
          throw new Error("deposito rifiutato, " + r.status);
        } catch (e) {
          controlla();
          if (giro === TENTATIVI) throw e;
          await aspetta(RIPROVA);
        } finally {
          ascolta.remove();
          spedizioni.delete(spedizione);
        }
      }
      spediti[n] = pezzi[n].quanti;
      mostra();
      cifrato.delete();
      for (;;) {
        controlla();
        try {
          const { path } = await p.ritira({ id, tipo, n });
          ritirati[n] = pezzi[n].quanti;
          mostra();
          return path;
        } catch (e) {
          if (definitivo(e)) throw e;
          await aspetta(RIPROVA); // il collegamento con Paseo sta tornando
        }
      }
    };

    // Un pezzo parte appena è cifrato, mentre si cifra il successivo.
    const partiti: Promise<string>[] = [];
    let errore: unknown;
    for (let n = 0; n < pezzi.length; n++) {
      const cifrato = await cifra(n);
      if (errore) throw errore;
      const partito = spedisci(n, cifrato);
      partito.catch((e) => (errore ??= e));
      partiti.push(partito);
      mostra();
    }
    consegnato();
    const [path] = await Promise.all(partiti);
    finito = true;
    return { id, path };
  } catch (e) {
    finito = true;
    void p.butta({ id, tipo }).catch(() => {});
    if (!vivo()) throw e;
    console.warn("[scatta-foto] passaggio cifrato non riuscito, carico da Paseo", e);
    return null;
  } finally {
    clearInterval(guardia);
    spedizioni.forEach((s) => s.cancel());
    file.chiudi();
    for (const t of temporanei) {
      try {
        if (t.exists) t.delete();
      } catch {}
    }
  }
}
