import { access, mkdir, open, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { chiudi } from "./passaggio";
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

export const percorso = (id: string, tipo: TipoFile) =>
  join(CARTELLA, `${eFoto(tipo) ? "foto" : "video"}-${id}.${tipo}`);

// I file che stanno arrivando. Il telefono può sparire a lungo (si passa a un'altra app) e poi riprendere,
// quindi il file a metà si toglie da solo solo dopo molte ore.
export const ABBANDONATO = 12 * 60 * 60_000;
const inArrivo = new Map<string, { avuti: Set<number>; mancano: number; scade?: NodeJS.Timeout }>();

async function togli(path: string) {
  clearTimeout(inArrivo.get(path)?.scade);
  inArrivo.delete(path);
  await rm(path, { force: true });
}

/** Crea il file vuoto e comincia ad aspettarne i pezzi. */
export async function prepara(path: string, totale: number) {
  inArrivo.set(path, { avuti: new Set(), mancano: totale, scade: setTimeout(() => void togli(path), ABBANDONATO) });
  await mkdir(CARTELLA, { recursive: true });
  await writeFile(path, "");
}

export const arrivato = (path: string, da: number) => inArrivo.get(path)?.avuti.has(da) ?? false;

export async function carica(pezzo: RpcInput<typeof caricaRpc>) {
  const { id, tipo, da, totale, byte } = spacca(pezzo);
  const path = percorso(id, tipo);
  if (da === 0 && !inArrivo.has(path)) await prepara(path, totale);
  return scrivi(path, da, byte);
}

export async function scrivi(path: string, da: number, byte: Uint8Array) {
  const arrivo = inArrivo.get(path);
  if (!arrivo) throw new Error("caricamento interrotto");
  // Un pezzo già scritto torna quando il collegamento cade prima della conferma.
  if (arrivo.avuti.has(da)) return { path };
  clearTimeout(arrivo.scade);
  arrivo.scade = setTimeout(() => void togli(path), ABBANDONATO);
  // Ogni pezzo va al suo posto, così possono arrivarne più d'uno insieme.
  const file = await open(path, "r+");
  try {
    await file.write(byte, 0, byte.length, da);
  } finally {
    await file.close();
  }
  if (!arrivo.avuti.has(da)) arrivo.mancano -= byte.length;
  arrivo.avuti.add(da);
  if (arrivo.mancano <= 0) {
    // Completo: il file resta. Lo si dimentica più tardi, l'ultimo pezzo può ancora tornare.
    clearTimeout(arrivo.scade);
    arrivo.scade = setTimeout(() => inArrivo.delete(path), ABBANDONATO);
  }
  return { path };
}

export async function butta({ id, tipo }: RpcInput<typeof buttaRpc>) {
  chiudi(id);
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
