// Il passaggio cifrato: il file deve arrivare identico anche se cadono depositi e ritiri, su Scambio non deve restare
// niente e non deve mai passare in chiaro. Se qualcuno tocca i dati, o non c'è Scambio, si torna a `caricaFile`.
import assert from "node:assert/strict";
import { createCipheriv, createHmac, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Avviso } from "../client/carica";
import * as corse from "../client/corse";
import { caricaCifrato } from "../client/passaggio";

const casa = (process.env.HOME = mkdtempSync(join(tmpdir(), "scatta-")));
const SEGRETO = "s".repeat(40);
const scambio = new Map<string, Buffer>(); // quello che Scambio tiene e vede
const telefono = new Map<string, Buffer>(); // i file sul telefono
const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

(globalThis as any).fetch = async (url: string, o: any) => {
  assert.equal(o.headers.Authorization, "Bearer " + SEGRETO);
  assert.ok(!url.includes("sig="));
  const c = scambio.get(url);
  if (o.method === "DELETE") return scambio.delete(url), new Response(null, { status: 204 });
  return c ? new Response(new Uint8Array(c)) : new Response(null, { status: 404 });
};

let depositi = 0;
let rallenta = 0;
class FileSystemUploadTask {
  progresso: any;
  fermo = false;
  addListener = (_: string, f: any) => ((this.progresso = f), { remove() {} });
  cancel = () => void (this.fermo = true);
  async start(url: string, file: any, o: any) {
    assert.equal(o.httpMethod, "PUT");
    if (++depositi % 3 === 1) throw new Error("rete caduta");
    const dati = telefono.get(file.uri)!;
    const [strada, firma] = url.split("?sig=");
    assert.equal(firma, createHmac("sha256", SEGRETO).update(strada.split("/api/")[1]).digest("base64url"));
    assert.equal(Number(strada.split("/").pop()), dati.length);
    this.progresso({ bytesSent: dati.length / 2, totalBytes: dati.length });
    await pausa(rallenta);
    if (this.fermo) throw new Error("fermato");
    scambio.set(strada, dati);
    return { status: 201 };
  }
}
class FileSystemFile {
  constructor(readonly uri: string) {}
  get exists() {
    return telefono.has(this.uri);
  }
  create = () => void telefono.set(this.uri, Buffer.alloc(0));
  delete = () => void telefono.delete(this.uri);
  open() {
    const uri = this.uri;
    return {
      offset: 0,
      size: telefono.get(uri)!.length,
      readBytes(n: number) {
        return new Uint8Array(telefono.get(uri)!.subarray(this.offset, (this.offset += n)));
      },
      writeBytes: (b: Uint8Array) => void telefono.set(uri, Buffer.concat([telefono.get(uri)!, b])),
      close() {},
    };
  }
}
(globalThis as any).expo = {
  modules: {
    FileSystem: { FileSystemFile, FileSystemUploadTask },
    ExpoCryptoAES: {
      EncryptionKey: { import: async (c: string) => Buffer.from(c, "base64") },
      async encryptAsync(chiaro: Uint8Array, chiave: Buffer, o: { additionalData: string }) {
        const nonce = randomBytes(12);
        const c = createCipheriv("aes-256-gcm", chiave, nonce);
        c.setAAD(Buffer.from(o.additionalData, "base64"));
        const tutto = Buffer.concat([nonce, c.update(chiaro), c.final(), c.getAuthTag()]);
        return { combined: async () => new Uint8Array(tutto) };
      },
    },
  },
};

async function prove() {
  const { apri, ritira } = await import("../server/passaggio");
  const { butta } = await import("../server/scatto");
  const dati = randomBytes(35 * 1024 * 1024 + 7); // tre pezzi, l'ultimo con una fetta corta
  telefono.set("v.mov", dati);
  const file = { uri: "v.mov", tipo: "mov" as const };
  const cartella = join(casa, "File Temporanei Agenti AI", "scatta-foto", "scatti");
  const p = { apri, ritira, butta };

  assert.equal(await caricaCifrato(file, p, () => {}, () => true), null, "senza Scambio non si passa");

  mkdirSync(join(casa, ".config", "scambio-ai"), { recursive: true });
  writeFileSync(join(casa, ".config/scambio-ai/config.json"), JSON.stringify({ origin: "https://scambio.test", adminSecret: SEGRETO }));

  // Ogni ritiro perde la prima conferma, e il primo cade prima di partire.
  let giri = 0;
  const visti: number[] = [];
  const esito = await caricaCifrato(
    file,
    {
      ...p,
      ritira: async (r) => {
        for (const c of scambio.values()) assert.equal(c.indexOf(dati.subarray(0, 32)), -1, "in chiaro su Scambio");
        if (++giri === 1) throw new Error("Update the host");
        const e = await ritira(r);
        if (giri % 2 === 0) throw new Error("Update the host");
        return e;
      },
    },
    (n) => visti.push(n),
    () => true,
  );
  assert.ok(esito && dati.equals(readFileSync(esito.path)), "file diverso");
  assert.equal(visti.at(-1), 100);
  await pausa(50);
  assert.equal(scambio.size, 0, "resti su Scambio");
  assert.deepEqual([...telefono.keys()], ["v.mov"], "resti sul telefono");

  // Dati toccati per strada: niente file rotto, si ricade sull'altro metodo.
  const toccato = await caricaCifrato(
    file,
    { ...p, ritira: async (r) => {
      for (const c of scambio.values()) c[100] ^= 1;
      return ritira(r).catch((e) => Promise.reject(Object.assign(e, { name: "DaemonRpcError" })));
    } },
    () => {},
    () => true,
  );
  assert.equal(toccato, null);

  // Annullato a metà.
  let vivo = true;
  rallenta = 1500;
  setTimeout(() => (vivo = false), 1200);
  await assert.rejects(caricaCifrato(file, p, () => {}, () => vivo));
  await pausa(2000);
  assert.equal(scambio.size, 0, "resti su Scambio");
  assert.deepEqual([...telefono.keys()], ["v.mov"], "resti sul telefono");
  assert.equal(readdirSync(cartella).length, 1, "resti sul computer");

  // Più file insieme: il secondo parte mentre il primo è ancora in viaggio, uno sbagliato non ferma gli altri e i
  // percorsi escono nell'ordine scelto.
  rallenta = 300;
  const gruppo = [5, 3, 0, 1].map((mega) => (mega ? randomBytes(mega * 1024 * 1024 + 1) : null));
  let insieme = 0;
  const messi: string[][] = [];
  const persi: number[][] = [];
  const conti: number[] = [];
  const corsa = () => ({
    ...p,
    carica: () => Promise.reject(new Error("non deve passare di qui")),
    scegli: async () =>
      gruppo.map((g, n) => ({
        peso: g?.length ?? 1000,
        async prepara() {
          if (!g) throw new Avviso("erroreFile");
          telefono.set(`g${n}.jpg`, g);
          insieme = Math.max(insieme, [...telefono.keys()].filter((k) => /^g\d.jpg\../.test(k)).length);
          return { uri: `g${n}.jpg`, tipo: "jpg" as const };
        },
      })),
    allega: async (...paths: string[]) => void messi.push(paths),
    errore: (_e: unknown, tutti: number, quanti: number) => void persi.push([quanti, tutti]),
  });
  const smetti = corse.ascolta(() => conti.push(corse.leggi("a")?.percento ?? -1));
  await corse.avvia("a", corsa());
  smetti();
  assert.ok(insieme > 0, "i file sono partiti uno per volta");
  assert.deepEqual(persi, [[1, 4]]);
  assert.deepEqual(messi[0].map((m) => readFileSync(m).length), [gruppo[0], gruppo[1], gruppo[3]].map((g) => g!.length));
  assert.ok(messi[0].every((m, i) => readFileSync(m).equals([gruppo[0], gruppo[1], gruppo[3]][i]!)), "ordine sbagliato");
  assert.ok(conti.some((c) => c > 0 && c < 100));

  // Annullati quando i primi sono già arrivati: non resta niente, nemmeno di quelli.
  const prima = readdirSync(cartella).length;
  const andata = corse.avvia("a", corsa());
  while ((corse.leggi("a")?.arrivati ?? 0) < 1) await pausa(5);
  corse.ferma("a");
  await andata;
  await pausa(300);
  assert.equal(messi.length, 1);
  assert.equal(scambio.size, 0, "resti su Scambio");
  assert.equal(readdirSync(cartella).length, prima, "resti sul computer");
  console.log("ok, passaggio cifrato,", depositi, "depositi,", giri, "ritiri");
  process.exit(0);
}
void prove();
