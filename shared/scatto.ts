import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// L'id finisce nel nome del file, quindi niente barre né punti.
const id = z.string().regex(/^[0-9a-z-]{8,40}$/);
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
