import type { PluginServerContext } from "@getpaseo/plugin/server";
import { carica, invia } from "./server/scatto";
import { caricaRpc, inviaRpc } from "./shared/scatto";

export default function contribute(server: PluginServerContext) {
  server.handle(caricaRpc, carica);
  server.handle(inviaRpc, invia);
  return () => {};
}
