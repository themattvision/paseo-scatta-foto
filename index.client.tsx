import {
  type PluginClientContext,
  type PluginComposerPillItemProps,
  useComposers,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { useRef, useState } from "react";
import { Platform } from "react-native";
import { Anteprima, type Azioni, fotocameraNativa, scattaNativo } from "./client/nativo";
import { testi } from "./client/testi";
import { apriFotocamera } from "./client/web";
import { caricaRpc, inviaRpc } from "./shared/scatto";

function FotoPill({ agentId, openPopover }: PluginComposerPillItemProps) {
  const carica = useRpc(caricaRpc);
  const invia = useRpc(inviaRpc);
  // Il foglio del telefono resta aperto a lungo: legge sempre il composer di adesso.
  const adesso = useComposers({ agentId });
  const composers = useRef(adesso);
  composers.current = adesso;
  const { t, locale } = useTranslation(testi);
  const [errore, setErrore] = useState(false);
  const azioni: Azioni = {
    carica: async (pezzo) => (await carica(pezzo)).path,
    invia: async (file) => {
      await invia({ ...file, agentId, lingua: locale.startsWith("it") ? "it" : "en" });
    },
    allega: async (path) => {
      const composer = composers.current[0];
      if (!composer) throw new Error("composer non trovato");
      composer.insertText(path + " ");
      await composer.focus().catch(() => {});
    },
  };
  return (
    <ComposerPill
      icon="Camera"
      label={t(errore ? "riprova" : "pillola")}
      title={t("titolo")}
      onPress={async () => {
        try {
          if (Platform.OS === "web") return await apriFotocamera({ t, ...azioni });
          const scatto = await scattaNativo(t);
          if (!scatto) return;
          openPopover(({ theme, close }) => (
            <Anteprima theme={theme} close={close} iniziale={scatto} azioni={azioni} />
          ));
        } catch (e) {
          console.error("[scatta-foto]", e);
          setErrore(true);
          setTimeout(() => setErrore(false), 2000);
        }
      }}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  // Un'app del telefono senza il modulo fotocamera: meglio nessuna pillola che una che non fa niente.
  if (Platform.OS !== "web" && !fotocameraNativa()) return () => {};
  return client.addComposerPillItem({
    id: "scatta-foto",
    title: testi.message("pillola"),
    Component: FotoPill,
  });
}
