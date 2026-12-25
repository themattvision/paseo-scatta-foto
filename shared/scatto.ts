import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// L'id finisce nel nome del file, quindi niente barre né punti.
const id = z.string().regex(/^[0-9a-z-]{8,40}$/);
const tipo = z.enum(["png", "jpg", "mp4", "webm", "mov"]);
export type TipoFile = z.infer<typeof tipo>;
export const eFoto = (t: TipoFile) => t === "png" || t === "jpg";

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
