import type { PluginServerContext } from "@getpaseo/plugin/server";
import { butta, carica, invia } from "./server/scatto";
import { buttaRpc, caricaRpc, inviaRpc } from "./shared/scatto";

export default function contribute(server: PluginServerContext) {
  server.handle(caricaRpc, carica);
  server.handle(inviaRpc, invia);
  server.handle(buttaRpc, butta);
  return () => {};
}
