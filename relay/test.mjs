// Checks a running relay: RELAY=http://localhost:8787 RELAY_SECRET=... node test.mjs
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";

const { RELAY, RELAY_SECRET } = process.env;
const id = randomBytes(16).toString("hex");
const at = (expires, piece, size) => `passage/${expires}/${id}/${piece}/${size}`;
const sign = (path, key = RELAY_SECRET) => createHmac("sha256", key).update(path).digest("base64url");
const put = async (path, body, sig = sign(path)) =>
  (await fetch(`${RELAY}/api/${path}?sig=${sig}`, { method: "PUT", body })).status;
const mine = (path, method = "GET") =>
  fetch(`${RELAY}/api/${path}`, { method, headers: { Authorization: "Bearer " + RELAY_SECRET } });

const soon = Date.now() + 3_600_000;
const big = randomBytes(16 * 1024 * 1024 + 16 * 28); // a full piece, as the plugin sends it
const path = at(soon, 0, big.length);

assert.equal(await put(path, big), 201);
assert.equal((await fetch(`${RELAY}/api/${path}`)).status, 403);
assert.equal((await fetch(`${RELAY}/api/${path}?sig=${sign(path)}`)).status, 403);
assert.ok(Buffer.from(await (await mine(path)).arrayBuffer()).equals(big));
assert.equal((await mine(path, "DELETE")).status, 204);
assert.equal((await mine(path)).status, 404);

const four = at(soon, 1, 4);
assert.equal(await put(four, randomBytes(4), ""), 403);
assert.equal(await put(four, randomBytes(4), sign(four, "x".repeat(40))), 403);
assert.equal(await put(four, randomBytes(4), sign(at(soon, 2, 4))), 403);
assert.equal(await put(four, randomBytes(5)), 400);
assert.equal(await put(at(Date.now() - 1000, 1, 4), randomBytes(4)), 410);
assert.equal(await put(at(Date.now() + 7 * 86_400_000, 1, 4), randomBytes(4)), 410);

// Nobody comes for it: it deletes itself.
const brief = at(Date.now() + 5000, 3, 4);
assert.equal(await put(brief, randomBytes(4)), 201);
assert.equal((await mine(brief)).status, 200);
await new Promise((ok) => setTimeout(ok, 9000));
assert.equal((await mine(brief)).status, 404);
console.log("ok, relay");
