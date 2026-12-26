import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// L'id finisce nel nome del file, quindi niente barre né punti.
const id = z.string().regex(/^[0-9a-z-]{8,40}$/);
export const MASSIMO = 200 * 1024 * 1024;
// Elenco chiuso, perché il tipo diventa l'estensione del file sul computer.
const FOTO = ["png", "jpg", "gif", "webp", "heic", "avif", "tiff", "bmp"] as const;
const VIDEO = ["mp4", "webm", "mov", "m4v", "mkv", "avi", "3gp"] as const;
const tipo = z.enum([...FOTO, ...VIDEO]);
export type TipoFile = z.infer<typeof tipo>;
export const eFoto = (t: TipoFile) => (FOTO as readonly string[]).includes(t);

/** Il tipo dal nome del file, null se non è una foto o un video che conosciamo. */
export function tipoDaNome(nome: string): TipoFile | null {
  const est = nome.split(/[?#]/)[0].split(".").pop()?.toLowerCase() ?? "";
  const pari: Record<string, string> = { jpeg: "jpg", heif: "heic", tif: "tiff" };
  return tipo.safeParse(pari[est] ?? est).data ?? null;
}

// Un pezzo di file viaggia in byte puri, senza JSON né base64: [lunghezza della testa][testa][byte].
const testa = z.object({ id, tipo, da: z.number().int().min(0), totale: z.number().int().positive() });
export type Testa = z.infer<typeof testa>;

export function impacca(t: Testa, byte: Uint8Array): Uint8Array {
  const scritta = JSON.stringify(t); // solo ASCII, un carattere un byte
  const tutto = new Uint8Array(1 + scritta.length + byte.length);
  tutto[0] = scritta.length;
  for (let i = 0; i < scritta.length; i++) tutto[1 + i] = scritta.charCodeAt(i);
  tutto.set(byte, 1 + scritta.length);
  return tutto;
}

export function spacca(tutto: Uint8Array): Testa & { byte: Uint8Array } {
  const fine = 1 + tutto[0];
  const t = testa.parse(JSON.parse(String.fromCharCode(...tutto.subarray(1, fine))));
  const byte = tutto.subarray(fine);
  if (!byte.length || t.da + byte.length > t.totale) throw new Error("pezzo fuori misura");
  return { ...t, byte };
}

// Carica foto e video a pezzi. Torna il percorso del file, che Allega incolla nel messaggio come un drag and drop.
export const caricaRpc = defineRpc({
  name: "scatto.carica",
  input: z.instanceof(Uint8Array),
  output: z.object({ path: z.string() }),
});

// Manda all'agente un file già caricato.
export const inviaRpc = defineRpc({
  name: "scatto.invia",
  input: z.object({ id, tipo, agentId: z.string(), lingua: z.enum(["en", "it"]) }),
  output: z.object({}),
});

// Toglie un file arrivato a metà, quando il caricamento viene annullato.
export const buttaRpc = defineRpc({
  name: "scatto.butta",
  input: z.object({ id, tipo }),
  output: z.object({}),
});
export type Butta = z.infer<typeof buttaRpc.input>;

// PASSAGGIO CIFRATO. Per caricare anche con l'app in secondo piano il telefono deve usare un indirizzo https:
// cifra il file, lo lascia in pezzi su un ponte (server/ponte.ts) e il computer li ritira, li apre e li cancella. La chiave passa solo
// da qui, dal collegamento cifrato di Paseo. Ogni pezzo è fatto di fette [12 byte di nonce][dati][16 di controllo],
// AES-256-GCM, legate alla loro posizione nel file.
export const FETTA = 1024 * 1024;
const PEZZO = 16 * FETTA;
export const EXTRA = 28;
export function taglia(totale: number) {
  const pezzi: { da: number; quanti: number; cifrati: number }[] = [];
  for (let da = 0; da < totale; da += PEZZO) {
    const quanti = Math.min(PEZZO, totale - da);
    pezzi.push({ da, quanti, cifrati: quanti + EXTRA * Math.ceil(quanti / FETTA) });
  }
  return pezzi;
}

// Apre un passaggio. Torna null se su questo computer il ponte non c'è, e si carica come prima.
export const apriRpc = defineRpc({
  name: "scatto.apri",
  input: z.object({ id, tipo, totale: z.number().int().positive().max(MASSIMO) }),
  output: z.object({ chiave: z.string(), indirizzi: z.array(z.string()) }).nullable(),
});

// Il pezzo `n` è sul ponte: il computer lo porta giù e lo mette al suo posto nel file.
export const ritiraRpc = defineRpc({
  name: "scatto.ritira",
  input: z.object({ id, tipo, n: z.number().int().min(0) }),
  output: z.object({ path: z.string() }),
});

// Impostazioni del ponte.
export const ponteRpc = defineRpc({
  name: "scatto.ponte",
  input: z.object({}),
  output: z.object({ origin: z.string().nullable(), proprio: z.boolean(), chiave: z.string().nullable() }),
});
export const collegaRpc = defineRpc({
  name: "scatto.collega",
  input: z.object({ indirizzo: z.string().max(300) }),
  output: z.object({ esito: z.enum(["ok", "scollegato", "indirizzo", "chiave", "assente"]) }),
});
