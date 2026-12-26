import { DurableObject } from "cloudflare:workers";

// Relay for the Paseo plugin "Instant Photo & Video Uploader". The phone leaves encrypted pieces here, even with its
// app in the background, and the computer that runs Paseo fetches and deletes them right away. The relay never gets
// the decryption key. The computer signs path, size and expiry of each piece, so the phone never sees the secret.
//   PUT    /api/passage/<expires>/<id>/<piece>/<size>?sig=<HMAC-SHA256>   phone, 201
//   GET    same path, Authorization: Bearer <RELAY_SECRET>                computer, 200 or 404
//   DELETE same path, Authorization: Bearer <RELAY_SECRET>                computer, 204
const LIMIT = 32 * 1024 * 1024; // the plugin sends pieces of 16 MB
const LONGEST = 2 * 86_400_000;
const ROW = 1024 * 1024; // a Durable Object value can hold up to 2 MB

const text = new TextEncoder();
const say = (status, message) => new Response(message + "\n", { status });

/** Compares two strings in a time that does not depend on where they differ. */
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", text.encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

async function signature(secret, message) {
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("raw", text.encode(secret), algorithm, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, text.encode(message)));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") return say(200, "The relay is running. Paste this address in the plugin settings.");
    const route = url.pathname.match(/^\/api\/(passage\/(\d{13})\/[a-f0-9]{32}\/\d{1,3}\/(\d{1,8}))$/);
    if (!route) return say(404, "Not found.");
    const secret = env.RELAY_SECRET ?? "";
    if (secret.length < 32) return say(500, "RELAY_SECRET is missing or shorter than 32 characters.");
    const [, path, expires, size] = route;
    const piece = env.PIECES.get(env.PIECES.idFromName(path));

    if (request.method === "PUT") {
      if (!(await same(url.searchParams.get("sig") ?? "", await signature(secret, path)))) return say(403, "Not allowed.");
      const left = Number(expires) - Date.now();
      if (left <= 0 || left > LONGEST) return say(410, "Expired.");
      if (Number(size) > LIMIT || request.headers.get("Content-Length") !== size) return say(400, "Wrong size.");
      return piece.fetch(request);
    }
    if (!(await same(request.headers.get("Authorization") ?? "", "Bearer " + secret))) return say(403, "Not allowed.");
    if (request.method === "GET" || request.method === "DELETE") return piece.fetch(request);
    return say(404, "Not found.");
  },
};

/** One encrypted piece. It deletes itself when it expires, in case nobody comes for it. */
export class Piece extends DurableObject {
  async fetch(request) {
    const { storage } = this.ctx;
    if (request.method === "DELETE") {
      await storage.deleteAlarm();
      await storage.deleteAll();
      return new Response(null, { status: 204 });
    }
    if (request.method === "GET") {
      const rows = await storage.get("rows");
      if (!rows) return say(404, "Not found.");
      let row = 0;
      const body = new ReadableStream({
        async pull(out) {
          if (row === rows) return out.close();
          out.enqueue(await storage.get("row" + row++));
        },
      });
      return new Response(body, { headers: { "Content-Type": "application/octet-stream" } });
    }
    const [, , , expires, , , size] = new URL(request.url).pathname.split("/");
    await storage.setAlarm(Number(expires));
    // Written one row at a time, so a piece is never held in memory as a whole.
    const row = new Uint8Array(ROW);
    let rows = 0;
    let filled = 0;
    let total = 0;
    for await (let chunk of request.body) {
      total += chunk.length;
      while (chunk.length) {
        const part = chunk.subarray(0, ROW - filled);
        row.set(part, filled);
        filled += part.length;
        chunk = chunk.subarray(part.length);
        if (filled === ROW) {
          await storage.put("row" + rows++, row.slice());
          filled = 0;
        }
      }
    }
    if (total !== Number(size)) return say(400, "Wrong size.");
    if (filled) await storage.put("row" + rows++, row.slice(0, filled));
    await storage.put("rows", rows); // written last, so a piece cut short does not exist
    return new Response(null, { status: 201 });
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
