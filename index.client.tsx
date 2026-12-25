import {
  type PluginClientContext,
  type PluginComposerPillItemProps,
  useComposers,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import { ComposerPill, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { Avviso, caricaFile, type Scelto } from "./client/carica";
import { fotocameraNativa, scattaNativo, scegliNativo } from "./client/nativo";
import { type Chiave, testi } from "./client/testi";
import { apriFotocamera, scegliDaWeb } from "./client/web";
import { buttaRpc, caricaRpc, inviaRpc } from "./shared/scatto";

const web = Platform.OS === "web";

/** Carica un file sul computer e ne scrive il percorso nel messaggio, come un drag and drop. */
function useAllega(agentId: string) {
  const carica = useRpc(caricaRpc);
  const butta = useRpc(buttaRpc);
  // Un caricamento dura a lungo: legge sempre il composer di adesso.
  const adesso = useComposers({ agentId });
  const composers = useRef(adesso);
  composers.current = adesso;
  return {
    carica,
    butta,
    allega: async (path: string) => {
      const composer = composers.current[0];
      if (!composer) throw new Error("composer non trovato");
      composer.insertText(path + " ");
      await composer.focus().catch(() => {});
    },
  };
}

/** La rotella di sistema è di 20 punti, più grande dello spazio dell'icona, che la taglierebbe. */
const Rotella = ({ size, color }: { size: number; color: string }) => (
  <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
    <ActivityIndicator size="small" color={color} style={{ flexShrink: 0, transform: [{ scale: size / 20 }] }} />
  </View>
);
// Rossa, per non confonderla con la spunta di caricamento riuscito.
const CONFERMA = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#ff453a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
};
/** Cerchio che si riempie, a scatti del 5% perché Paseo tiene in memoria ogni icona diversa. Serve `opacity`, iOS ignora `stroke-opacity`. */
const anello = (percento: number) => {
  const cerchio = (altro: string) =>
    `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3" ${altro}/>`;
  const pieno = (Math.round(percento / 5) * 5 * 56.55) / 100;
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${cerchio('opacity="0.25"')}${cerchio(`stroke-dasharray="${pieno} 56.55" transform="rotate(-90 12 12)"`)}</svg>`,
  };
};
const RIPENSA = 3000; // quanto restano la X e la conferma prima di tornare al caricamento

type Fase = "fermo" | "carico" | "annulla" | "conferma" | "fatto";

/**
 * Pulsante di sola icona. Prima prepara il file (rotella e «Preparo»), poi carica (cerchio che si
 * riempie e percentuale), poi mostra una spunta.
 * Toccato mentre carica mostra la X, poi la spunta rossa di conferma, e al terzo tocco annulla.
 */
function Pulsante(p: {
  agentId: string;
  icona: string;
  titolo: Chiave;
  errore: Chiave;
  scegli: () => Promise<Scelto | null>;
}) {
  const { carica, butta, allega } = useAllega(p.agentId);
  const { t } = useTranslation(testi);
  const toast = useToast();
  const [percento, setPercento] = useState<number | null>(null);
  const [fase, setFase] = useState<Fase>("fermo");
  // Il caricamento di adesso. Uno annullato non è più questo, e quello che gli resta da fare non tocca il pulsante.
  const corsa = useRef<object | null>(null);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  useEffect(() => {
    if (fase === "fermo" || fase === "carico") return;
    const fine = setTimeout(() => setFase(fase === "fatto" ? "fermo" : "carico"), fase === "fatto" ? 1500 : RIPENSA);
    return () => clearTimeout(fine);
  }, [fase]);

  const chiudi = (esito: Fase) => {
    corsa.current = null;
    setPercento(null);
    setFase(esito);
  };

  const avvia = async () => {
    const questa = {};
    const mia = () => corsa.current === questa;
    corsa.current = questa;
    setFase("carico");
    let scelto: Scelto | null = null;
    try {
      scelto = await p.scegli();
      if (!mia()) return;
      if (!scelto) return chiudi("fermo");
      const { path } = await caricaFile(scelto, carica, butta, setPercento, () => vivo.current && mia());
      await allega(path);
      chiudi("fatto");
    } catch (e) {
      if (!mia()) return;
      console.error("[scatta-foto]", e);
      toast.error(t(e instanceof Avviso ? e.chiave : scelto ? "erroreInvio" : p.errore));
      chiudi("fermo");
    }
  };

  const aspetto = {
    fermo: [p.icona, p.titolo],
    carico: [percento === null ? Rotella : anello(percento), "fermare"],
    annulla: ["X", "annulla"],
    conferma: [CONFERMA, "confermaAnnulla"],
    fatto: ["Check", p.titolo],
  } as const;
  const [icona, titolo] = aspetto[fase];

  return (
    <ComposerPill
      icon={icona}
      label={fase === "fermo" || fase === "fatto" ? "" : percento === null ? t("preparo") : percento + "%"}
      title={t(titolo)}
      // Senza tornare la promise, altrimenti Paseo spegne il pulsante e non si può più annullare.
      onPress={() => {
        if (fase === "carico") setFase("annulla");
        else if (fase === "annulla") setFase("conferma");
        else if (fase === "conferma") chiudi("fermo");
        // Un tocco per annullare arrivato a file appena finito non deve farne partire un altro.
        else if (fase === "fermo") void avvia();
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
