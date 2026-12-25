import {
  type PluginClientContext,
  type PluginComposerPillItemProps,
  useComposers,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Platform } from "react-native";
import { testi } from "./client/testi";
import { apriFotocamera } from "./client/web";
import { caricaRpc, inviaRpc } from "./shared/scatto";

function FotoPill({ agentId }: PluginComposerPillItemProps) {
  const carica = useRpc(caricaRpc);
  const invia = useRpc(inviaRpc);
  const composers = useComposers({ agentId });
  const { t, locale } = useTranslation(testi);
  const [errore, setErrore] = useState(false);
  return (
    <ComposerPill
      icon="Camera"
      label={t(errore ? "riprova" : "pillola")}
      title={t("titolo")}
      onPress={async () => {
        try {
          await apriFotocamera({
            t,
            carica: async (pezzo) => (await carica(pezzo)).path,
            invia: async (file) => {
              await invia({ ...file, agentId, lingua: locale.startsWith("it") ? "it" : "en" });
            },
            allega: async (path) => {
              const composer = composers[0];
              if (!composer) throw new Error("composer non trovato");
              composer.insertText(path + " ");
              await composer.focus().catch(() => {});
            },
          });
        } catch {
          setErrore(true);
          setTimeout(() => setErrore(false), 2000);
        }
      }}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  // La fotocamera vive nel browser: nell'app del telefono la pillola non farebbe niente.
  if (Platform.OS !== "web") return () => {};
  return client.addComposerPillItem({
    id: "scatta-foto",
    title: testi.message("pillola"),
    Component: FotoPill,
  });
}
