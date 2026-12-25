import {
  type PluginClientContext,
  type PluginComposerPillItemProps,
  useComposers,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { useRef } from "react";
import { Platform } from "react-native";
import { Anteprima, type Azioni, fotocameraNativa, type Modo, scattaNativo } from "./client/nativo";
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
  const apri = async (modo: Modo) => {
    try {
      if (Platform.OS === "web") return await apriFotocamera({ modo, t, ...azioni });
      const scatto = await scattaNativo(t, modo);
      if (!scatto) return;
      openPopover(({ theme, close }) => (
        <Anteprima theme={theme} close={close} iniziale={scatto} azioni={azioni} />
      ));
    } catch (e) {
      console.error("[scatta-foto]", e);
      throw new Error(t("erroreNativo")); // Paseo lo mostra come avviso
    }
  };
  // Solo icone, senza testo (scelta di Matteo). Il titolo resta per il mouse e gli screen reader.
  return (
    <>
      <ComposerPill icon="Camera" label="" title={t("apriFoto")} onPress={() => apri("foto")} />
      <ComposerPill icon="Video" label="" title={t("apriVideo")} onPress={() => apri("video")} />
    </>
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
