import { createDecipheriv, randomBytes } from "node:crypto";
import type { RpcInput } from "@getpaseo/plugin";
import { type apriRpc, EXTRA, FETTA, type ritiraRpc, taglia } from "../shared/scatto";
import { chiedi, configurazione, indirizzi, type Ponte } from "./ponte";
import { ABBANDONATO, arrivato, percorso, prepara, scrivi } from "./scatto";

// Il passaggio cifrato visto dal computer (il perché sta in shared/scatto.ts). Il computer firma da solo gli indirizzi
// con la chiave del ponte, quindi al telefono arrivano solo permessi per depositare quei pezzi.
type Aperto = {
  ponte: Ponte;
  chiave: Buffer;
  pezzi: ReturnType<typeof taglia>;
  indirizzi: ReturnType<typeof indirizzi>;
  ritiri: Map<number, Promise<{ path: string }>>;
};
const aperti = new Map<string, Aperto>();

// Se la cancellazione non riesce ci pensa la scadenza sul ponte: i dati restano comunque illeggibili.
const cancella = (a: Aperto, n: number) => void chiedi(a.ponte, a.indirizzi[n].url, "DELETE").catch(() => {});

export async function apri({ id, tipo, totale }: RpcInput<typeof apriRpc>) {
  const ponte = await configurazione();
  if (!ponte) return null;
  await prepara(percorso(id, tipo), totale);
  const pezzi = taglia(totale);
  const chiave = randomBytes(32);
  const strade = indirizzi(ponte, pezzi.map((p) => p.cifrati), ABBANDONATO);
  aperti.set(id, { ponte, chiave, pezzi, indirizzi: strade, ritiri: new Map() });
  setTimeout(() => chiudi(id), ABBANDONATO).unref();
  return { chiave: chiave.toString("base64"), indirizzi: strade.map((s) => s.firmato) };
}

async function scarica(a: Aperto, n: number) {
  for (let giro = 1; ; giro++) {
    try {
      const r = await chiedi(a.ponte, a.indirizzi[n].url, "GET");
      if (!r.ok) throw new Error("pezzo non trovato, " + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (giro === 3) throw e;
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  }
}

function decifra(chiave: Buffer, da: number, cifrato: Buffer) {
  const fette: Buffer[] = [];
  for (let i = 0; i < cifrato.length; i += FETTA + EXTRA) {
    const fetta = cifrato.subarray(i, i + FETTA + EXTRA);
    const d = createDecipheriv("aes-256-gcm", chiave, fetta.subarray(0, 12));
    d.setAAD(Buffer.from(String(da + fette.length * FETTA)));
    d.setAuthTag(fetta.subarray(-16));
    fette.push(Buffer.concat([d.update(fetta.subarray(12, -16)), d.final()]));
  }
  return Buffer.concat(fette);
}

export async function ritira({ id, tipo, n }: RpcInput<typeof ritiraRpc>) {
  const a = aperti.get(id);
  const pezzo = a?.pezzi[n];
  if (!a || !pezzo) throw new Error("passaggio chiuso");
  const path = percorso(id, tipo);
  if (arrivato(path, pezzo.da)) return { path };
  // Il telefono può richiederlo mentre il primo ritiro è ancora in corso.
  let ritiro = a.ritiri.get(n);
  if (!ritiro) {
    ritiro = (async () => {
      const byte = decifra(a.chiave, pezzo.da, await scarica(a, n));
      if (byte.length !== pezzo.quanti) throw new Error("pezzo fuori misura");
      const esito = await scrivi(path, pezzo.da, byte);
      cancella(a, n);
      return esito;
    })();
    a.ritiri.set(n, ritiro);
    ritiro.catch(() => a.ritiri.delete(n));
  }
  return ritiro;
}

/** Dimentica il passaggio e toglie dal ponte i pezzi rimasti. */
export function chiudi(id: string) {
  const a = aperti.get(id);
  if (!a) return;
  aperti.delete(id);
  a.pezzi.forEach((_, n) => a.ritiri.has(n) || cancella(a, n));
}
