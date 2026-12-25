import { access, mkdir, open, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { type buttaRpc, type caricaRpc, eFoto, type inviaRpc, spacca, type TipoFile } from "../shared/scatto";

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

// I file che stanno arrivando. Se i pezzi smettono (telefono spento, app chiusa) il file a metà si toglie da solo.
const ABBANDONATO = 5 * 60_000;
const inArrivo = new Map<string, { mancano: number; scade?: NodeJS.Timeout }>();

async function togli(path: string) {
  clearTimeout(inArrivo.get(path)?.scade);
  inArrivo.delete(path);
  await rm(path, { force: true });
}

export async function carica(pezzo: RpcInput<typeof caricaRpc>) {
  const { id, tipo, da, totale, byte } = spacca(pezzo);
  const path = percorso(id, tipo);
  if (da === 0) {
    await mkdir(CARTELLA, { recursive: true });
    inArrivo.set(path, { mancano: totale });
  }
  const arrivo = inArrivo.get(path);
  if (!arrivo) throw new Error("caricamento interrotto");
  clearTimeout(arrivo.scade);
  arrivo.scade = setTimeout(() => void togli(path), ABBANDONATO);
  // Ogni pezzo va al suo posto, così possono arrivarne più d'uno insieme.
  const file = await open(path, da === 0 ? "w" : "r+");
  try {
    await file.write(byte, 0, byte.length, da);
  } finally {
    await file.close();
  }
  arrivo.mancano -= byte.length;
  if (arrivo.mancano <= 0) {
    clearTimeout(arrivo.scade);
    inArrivo.delete(path);
  }
  return { path };
}

export async function butta({ id, tipo }: RpcInput<typeof buttaRpc>) {
  await togli(percorso(id, tipo));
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
