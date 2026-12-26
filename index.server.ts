import type { PluginServerContext } from "@getpaseo/plugin/server";
import { apri, ritira } from "./server/passaggio";
import { collega, ponte } from "./server/ponte";
import { butta, carica, invia } from "./server/scatto";
import { apriRpc, buttaRpc, caricaRpc, collegaRpc, inviaRpc, ponteRpc, ritiraRpc } from "./shared/scatto";

export default function contribute(server: PluginServerContext) {
  server.handle(caricaRpc, carica);
  server.handle(inviaRpc, invia);
  server.handle(buttaRpc, butta);
  server.handle(apriRpc, apri);
  server.handle(ritiraRpc, ritira);
  server.handle(ponteRpc, ponte);
  server.handle(collegaRpc, collega);
  return () => {};
}
