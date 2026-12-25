import type { PluginServerContext } from "@getpaseo/plugin/server";
import { apri, ritira } from "./server/passaggio";
import { butta, carica, invia } from "./server/scatto";
import { apriRpc, buttaRpc, caricaRpc, inviaRpc, ritiraRpc } from "./shared/scatto";

export default function contribute(server: PluginServerContext) {
  server.handle(caricaRpc, carica);
  server.handle(inviaRpc, invia);
  server.handle(buttaRpc, butta);
  server.handle(apriRpc, apri);
  server.handle(ritiraRpc, ritira);
  return () => {};
}
