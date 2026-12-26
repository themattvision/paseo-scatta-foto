import { createHmac, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { collegaRpc, ponteRpc } from "../shared/scatto";

// Il ponte per il caricamento in secondo piano è facoltativo. Chi lo vuole si installa quello della cartella relay/ nel
// proprio Cloudflare e lo collega dalle impostazioni del plugin. Chi ha già Scambio AI su questo computer usa quello.
export type Ponte = { origin: string; adminSecret: string };
const proprio = () => join(homedir(), ".config", "paseo-scatta-foto", "relay.json");
const scambio = () => join(homedir(), ".config", "scambio-ai", "config.json");

async function leggi(file: string): Promise<Partial<Ponte>> {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return {};
  }
}
async function scrivi(ponte: Partial<Ponte>) {
  await mkdir(dirname(proprio()), { recursive: true, mode: 0o700 });
  await writeFile(proprio(), JSON.stringify(ponte), { mode: 0o600 });
}

export async function configurazione(): Promise<Ponte | null> {
  for (const file of [proprio(), scambio()]) {
    const { origin, adminSecret } = await leggi(file);
    if (origin?.startsWith("https://") && adminSecret && adminSecret.length >= 32) return { origin, adminSecret };
  }
  return null;
}

/** Gli indirizzi dei pezzi, e quelli firmati con cui il telefono può solo depositare proprio quei pezzi. */
export function indirizzi({ origin, adminSecret }: Ponte, misure: number[], dura: number) {
  const dove = `passage/${Date.now() + dura}/${randomBytes(16).toString("hex")}`;
  return misure.map((byte, n) => {
    const strada = `${dove}/${n}/${byte}`;
    const url = new URL("/api/" + strada, origin).href;
    return { url, firmato: url + "?sig=" + createHmac("sha256", adminSecret).update(strada).digest("base64url") };
  });
}

export const chiedi = (ponte: Ponte, url: string, method: string) =>
  fetch(url, {
    method,
    headers: { Authorization: "Bearer " + ponte.adminSecret },
    signal: (AbortSignal as any).timeout(120_000),
  });

/** Stato per le impostazioni. La chiave si mostra solo finché serve a creare il ponte. */
export async function ponte(): Promise<RpcOutput<typeof ponteRpc>> {
  const attivo = await configurazione();
  const mio = await leggi(proprio());
  if (attivo) return { origin: attivo.origin, proprio: attivo.origin === mio.origin, chiave: null };
  if (!mio.adminSecret) await scrivi({ adminSecret: (mio.adminSecret = randomBytes(32).toString("base64url")) });
  return { origin: null, proprio: false, chiave: mio.adminSecret };
}

/** Collega il ponte dopo averci fatto passare un pezzo di prova. Con un indirizzo vuoto lo scollega. */
export async function collega({ indirizzo }: RpcInput<typeof collegaRpc>): Promise<RpcOutput<typeof collegaRpc>> {
  const { adminSecret = "" } = await leggi(proprio());
  if (!indirizzo.trim()) {
    await scrivi({ adminSecret });
    return { esito: "scollegato" };
  }
  let origin: string;
  try {
    origin = new URL(indirizzo.trim().replace(/^(?!https?:)/, "https://")).origin;
    if (!origin.startsWith("https://")) throw new Error("serve https");
  } catch {
    return { esito: "indirizzo" };
  }
  const nuovo = { origin, adminSecret };
  try {
    const prova = randomBytes(64);
    const [{ url, firmato }] = indirizzi(nuovo, [prova.length], 60_000);
    const messo = await fetch(firmato, { method: "PUT", body: prova, signal: (AbortSignal as any).timeout(20_000) });
    if (messo.status === 403 || messo.status === 500) return { esito: "chiave" };
    if (messo.status !== 201) return { esito: "assente" };
    const tornato = Buffer.from(await (await chiedi(nuovo, url, "GET")).arrayBuffer());
    await chiedi(nuovo, url, "DELETE");
    if (!tornato.equals(prova)) return { esito: "assente" };
  } catch (e) {
    console.error("ponte non raggiunto", e instanceof Error ? e.message : e);
    return { esito: "assente" };
  }
  await scrivi(nuovo);
  return { esito: "ok" };
}
