// Un caricamento con il collegamento che cade di continuo deve arrivare identico, e uno annullato non deve
// lasciare niente. Usa il codice vero di client e server, in una home finta. Si lancia con `npm test`.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { caricaFile } from "../client/carica";

const casa = (process.env.HOME = mkdtempSync(join(tmpdir(), "scatta-")));

async function prove() {
  const { carica: caricaVera, butta } = await import("../server/scatto");
  const carica = (pezzo: Uint8Array) => caricaVera(pezzo as Uint8Array<ArrayBuffer>);
  const dati = new Uint8Array(randomBytes(3_000_001));
  (globalThis as any).expo = {
    modules: {
      FileSystem: {
        FileSystemFile: class {
          open = () => ({
            offset: 0,
            size: dati.length,
            readBytes(n: number) {
              return dati.slice(this.offset, (this.offset += n));
            },
            close() {},
          });
        },
      },
    },
  };
  const file = { uri: "x", tipo: "mov" as const };
  const persa = () => new Error("Update the host to use plugin subscriptions and binary plugin RPC");

  // Cade ogni 3 pezzi, una volta prima di arrivare e una volta dopo, quando manca solo la conferma.
  let n = 0;
  let sospesi = 0;
  const { path } = await caricaFile(
    file,
    async (pezzo) => {
      const giro = ++n;
      if (giro === 1) {
        await carica(pezzo);
        throw persa();
      }
      if (giro % 6 === 0) throw persa();
      const r = await carica(pezzo);
      if (giro % 3 === 0) throw persa();
      return r;
    },
    butta,
    (_p, sospeso) => sospeso && sospesi++,
    () => true,
  );
  assert.ok(path.startsWith(casa), "ha scritto fuori dalla home finta");
  assert.ok(sospesi > 2, "il collegamento non è mai caduto");
  assert.deepEqual(new Uint8Array(readFileSync(path)), dati);

  // Annullato mentre è sospeso.
  let vivo = true;
  let inviati = 0;
  await assert.rejects(
    caricaFile(
      file,
      async (pezzo) => {
        if (++inviati > 3) {
          setTimeout(() => (vivo = false), 100);
          throw persa();
        }
        return carica(pezzo);
      },
      butta,
      () => {},
      () => vivo,
    ),
    /annullato/,
  );
  await new Promise((ok) => setTimeout(ok, 100));
  const cartella = join(casa, "File Temporanei Agenti AI", "scatta-foto", "scatti");
  assert.equal(existsSync(cartella) && readdirSync(cartella).length, 1);

  // Un errore vero del computer non si riprova all'infinito.
  await assert.rejects(
    caricaFile(file, async () => Promise.reject(Object.assign(new Error("disco pieno"), { name: "DaemonRpcError" })), butta, () => {}, () => true),
    /disco pieno/,
  );
  console.log("ok,", n, "invii,", sospesi, "sospensioni");
  process.exit(0);
}
void prove();
