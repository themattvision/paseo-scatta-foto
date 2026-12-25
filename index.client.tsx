import {
  type PluginClientContext,
  type PluginComposerPillItemProps,
  useComposers,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import { ComposerPill, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { Avviso, caricaFile, fotocameraNativa, scattaNativo, type Scelto, scegliNativo } from "./client/nativo";
import { type Chiave, testi } from "./client/testi";
import { apriFotocamera, scegliDaWeb } from "./client/web";
import { caricaRpc, inviaRpc } from "./shared/scatto";

const web = Platform.OS === "web";

/** Carica un file sul computer e ne scrive il percorso nel messaggio, come un drag and drop. */
function useAllega(agentId: string) {
  const carica = useRpc(caricaRpc);
  // Un caricamento dura a lungo: legge sempre il composer di adesso.
  const adesso = useComposers({ agentId });
  const composers = useRef(adesso);
  composers.current = adesso;
  return {
    carica: async (pezzo: Parameters<typeof carica>[0]) => (await carica(pezzo)).path,
    allega: async (path: string) => {
      const composer = composers.current[0];
      if (!composer) throw new Error("composer non trovato");
      composer.insertText(path + " ");
      await composer.focus().catch(() => {});
    },
  };
}

/** Pulsante di sola icona. Durante il caricamento mostra la rotella e la percentuale, poi una spunta. */
function Pulsante(p: {
  agentId: string;
  icona: string;
  titolo: Chiave;
  errore: Chiave;
  scegli: () => Promise<Scelto | null>;
}) {
  const { carica, allega } = useAllega(p.agentId);
  const { t } = useTranslation(testi);
  const toast = useToast();
  const [percento, setPercento] = useState<number | null>(null);
  const [fatto, setFatto] = useState(false);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  useEffect(() => {
    if (!fatto) return;
    const fine = setTimeout(() => setFatto(false), 1500);
    return () => clearTimeout(fine);
  }, [fatto]);

  return (
    <ComposerPill
      icon={fatto ? "Check" : p.icona}
      label={percento === null ? "" : percento + "%"}
      title={t(p.titolo)}
      // La promise fa comparire la rotella di Paseo, anche mentre il telefono prepara il video.
      onPress={async () => {
        let scelto: Scelto | null = null;
        try {
          scelto = await p.scegli();
          if (!scelto) return;
          await allega(await caricaFile(scelto, carica, setPercento, () => vivo.current));
          setFatto(true);
        } catch (e) {
          console.error("[scatta-foto]", e);
          toast.error(t(e instanceof Avviso ? e.chiave : scelto ? "erroreInvio" : p.errore));
        } finally {
          setPercento(null);
        }
      }}
    />
  );
}

/** Nel browser la fotocamera è un pannello del plugin, con la sua anteprima e i suoi tasti. */
function PulsanteWeb({ agentId, modo }: { agentId: string; modo: "foto" | "video" }) {
  const azioni = useAllega(agentId);
  const invia = useRpc(inviaRpc);
  const { t, locale } = useTranslation(testi);
  return (
    <ComposerPill
      icon={modo === "foto" ? "Camera" : "Video"}
      label=""
      title={t(modo === "foto" ? "apriFoto" : "apriVideo")}
      onPress={() =>
        apriFotocamera({
          modo,
          t,
          ...azioni,
          invia: async (file) => {
            await invia({ ...file, agentId, lingua: locale.startsWith("it") ? "it" : "en" });
          },
        })
      }
    />
  );
}

// Solo icone, senza testo (scelta di Matteo). Il titolo resta per il mouse e gli screen reader.
function Pulsanti({ agentId }: PluginComposerPillItemProps) {
  const { t } = useTranslation(testi);
  const nativo = { agentId, errore: "erroreNativo" as const };
  return (
    <>
      {web ? (
        <>
          <PulsanteWeb agentId={agentId} modo="foto" />
          <PulsanteWeb agentId={agentId} modo="video" />
        </>
      ) : (
        <>
          <Pulsante {...nativo} icona="Camera" titolo="apriFoto" scegli={() => scattaNativo(t, "foto")} />
          <Pulsante {...nativo} icona="Video" titolo="apriVideo" scegli={() => scattaNativo(t, "video")} />
        </>
      )}
      <Pulsante
        agentId={agentId}
        icona="Upload"
        titolo="apriCarica"
        errore="erroreFile"
        scegli={web ? scegliDaWeb : scegliNativo}
      />
    </>
  );
}

export default function contribute(client: PluginClientContext) {
  // Un'app del telefono senza il modulo fotocamera: meglio nessun pulsante che uno che non fa niente.
  if (!web && !fotocameraNativa()) return () => {};
  return client.addComposerPillItem({
    id: "scatta-foto",
    title: testi.message("pillola"),
    Component: Pulsanti,
  });
}
