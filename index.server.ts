import type { PluginServerContext } from "@getpaseo/plugin/server";
import { inviaFoto, salvaFoto } from "./server/scatto";
import { inviaFotoRpc, salvaFotoRpc } from "./shared/scatto";

export default function contribute(server: PluginServerContext) {
  server.handle(inviaFotoRpc, inviaFoto);
  server.handle(salvaFotoRpc, salvaFoto);
  return () => {};
}
