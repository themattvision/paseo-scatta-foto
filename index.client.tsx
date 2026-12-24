import {
  type PluginClientContext,
  type PluginComposerPillItemProps,
  useComposers,
  useRpc,
} from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { apriFotocamera } from "./client/web";
import { inviaFotoRpc, salvaFotoRpc } from "./shared/scatto";

function FotoPill({ agentId }: PluginComposerPillItemProps) {
  const invia = useRpc(inviaFotoRpc);
  const salva = useRpc(salvaFotoRpc);
  const composers = useComposers({ agentId });
  const [label, setLabel] = useState("Foto");
  return (
    <ComposerPill
      icon="Camera"
      label={label}
      title="Scatta una foto"
      onPress={async () => {
        try {
          await apriFotocamera({
            onInvia: async (dataUrl) => {
              const r = await invia({ agentId, base64: dataUrl });
              if (!r.ok) throw new Error(r.error || "errore");
            },
            onAllega: async (dataUrl) => {
              const r = await salva({ base64: dataUrl });
              if (!r.ok || !r.path) throw new Error(r.error || "errore");
              const composer = composers[0];
              if (!composer) throw new Error("composer non trovato");
              composer.insertText(r.path + " ");
              await composer.focus().catch(() => {});
            },
          });
        } catch {
          setLabel("Riprova");
          setTimeout(() => setLabel("Foto"), 2000);
        }
      }}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  return client.addComposerPillItem({
    id: "scatta-foto",
    title: "Scatta foto",
    Component: FotoPill,
  });
}
