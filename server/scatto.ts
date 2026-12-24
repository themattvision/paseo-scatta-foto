import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { inviaFotoRpc, salvaFotoRpc } from "../shared/scatto";

// Forma minima di ciò che usiamo di paseo, per non importare @getpaseo/client.
type PaseoLike = {
  agents: {
    ref(id: string): {
      send(text: string, opts?: { activeTurnBehavior?: "queue" | "interrupt" }): Promise<void>;
    };
  };
};

const CARTELLA = join(homedir(), "File Temporanei Agenti AI", "scatta-foto", "scatti");

// Scrive il PNG su disco e torna il percorso assoluto.
async function salvaPng(base64raw: string): Promise<string> {
  const base64 = base64raw.replace(/^data:image\/png;base64,/, "");
  if (!base64) throw new Error("foto mancante");
  const bytes = Buffer.from(base64, "base64");
  await mkdir(CARTELLA, { recursive: true });
  const path = join(CARTELLA, `foto-${Date.now()}.png`);
  await writeFile(path, bytes);
  return path;
}

// Solo salvataggio: il client userà il percorso per incollarlo nel messaggio.
export async function salvaFoto(input: RpcInput<typeof salvaFotoRpc>) {
  try {
    const path = await salvaPng(input.base64);
    console.log("[scatta-foto] foto salvata", path);
    return { ok: true, path };
  } catch (e) {
    console.error("[scatta-foto] errore salvataggio foto:", e);
    return { ok: false, error: e instanceof Error ? e.message : "errore" };
  }
}

export async function inviaFoto(input: RpcInput<typeof inviaFotoRpc>, ctx: PluginHandlerContext) {
  try {
    const path = await salvaPng(input.base64);
    const paseo = ctx.paseo as unknown as PaseoLike;
    const testo = `Ho scattato una foto con la fotocamera. Il file è ${path}. Aprila e guarda cosa mostra.`;
    await paseo.agents.ref(input.agentId).send(testo, { activeTurnBehavior: "queue" });
    console.log("[scatta-foto] foto inviata all'agente", input.agentId, path);
    return { ok: true };
  } catch (e) {
    console.error("[scatta-foto] errore invio foto:", e);
    return { ok: false, error: e instanceof Error ? e.message : "errore" };
  }
}
