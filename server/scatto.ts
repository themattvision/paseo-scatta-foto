import { access, appendFile, mkdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { type buttaRpc, type caricaRpc, eFoto, type inviaRpc, type TipoFile } from "../shared/scatto";

// Forma minima di ciò che usiamo di paseo, per non importare @getpaseo/client.
type PaseoLike = {
  agents: {
    ref(id: string): {
      send(text: string, opts?: { activeTurnBehavior?: "queue" | "interrupt" }): Promise<void>;
    };
  };
};

const CARTELLA = join(homedir(), "File Temporanei Agenti AI", "scatta-foto", "scatti");

const percorso = (id: string, tipo: TipoFile) =>
  join(CARTELLA, `${eFoto(tipo) ? "foto" : "video"}-${id}.${tipo}`);

export async function carica({ id, tipo, primo, base64 }: RpcInput<typeof caricaRpc>) {
  const path = percorso(id, tipo);
  const bytes = Buffer.from(base64, "base64");
  if (primo) {
    await mkdir(CARTELLA, { recursive: true });
    await writeFile(path, bytes);
  } else {
    await appendFile(path, bytes);
  }
  return { path };
}

export async function butta({ id, tipo }: RpcInput<typeof buttaRpc>) {
  await rm(percorso(id, tipo), { force: true });
  return {};
}

const messaggio = {
  en: {
    foto: (p: string) => `I am sending you a photo. The file is ${p}. Open it and look at what it shows.`,
    video: (p: string) =>
      `I am sending you a video. The file is ${p}. Watch it, and if you cannot open videos directly extract some frames with ffmpeg and transcribe the audio.`,
  },
  it: {
    foto: (p: string) => `Ti mando una foto. Il file è ${p}. Aprila e guarda cosa mostra.`,
    video: (p: string) =>
      `Ti mando un video. Il file è ${p}. Guardalo, e se non puoi aprire i video direttamente estrai alcuni fotogrammi con ffmpeg e trascrivi l'audio.`,
  },
};

export async function invia(
  { id, tipo, agentId, lingua }: RpcInput<typeof inviaRpc>,
  ctx: PluginHandlerContext,
) {
  const path = percorso(id, tipo);
  await access(path);
  const testo = messaggio[lingua][eFoto(tipo) ? "foto" : "video"](path);
  await (ctx.paseo as unknown as PaseoLike).agents
    .ref(agentId)
    .send(testo, { activeTurnBehavior: "queue" });
  return {};
}
