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

// Carica foto e video a pezzi, perché un video non sta in un messaggio solo.
// Torna il percorso del file, che Allega incolla nel messaggio come un drag and drop.
export const caricaRpc = defineRpc({
  name: "scatto.carica",
  input: z.object({ id, tipo, primo: z.boolean(), base64: z.string().max(2_000_000) }),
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
