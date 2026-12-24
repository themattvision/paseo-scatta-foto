import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// Il client manda al server la foto scattata (PNG in base64) per l'agente indicato.
// Il server la salva su disco e la invia all'agente come messaggio.
export const inviaFotoRpc = defineRpc({
  name: "scatto.invia",
  input: z.object({
    agentId: z.string(),
    base64: z.string(),
  }),
  output: z.object({
    ok: z.boolean(),
    error: z.string().optional(),
  }),
});

// Salva soltanto la foto su disco e restituisce il percorso del file.
// Serve all'Allega: il client incolla quel percorso nel messaggio, come un drag and drop.
export const salvaFotoRpc = defineRpc({
  name: "scatto.salva",
  input: z.object({
    base64: z.string(),
  }),
  output: z.object({
    ok: z.boolean(),
    path: z.string().optional(),
    error: z.string().optional(),
  }),
});
