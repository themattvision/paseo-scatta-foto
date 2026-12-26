import {
  type PluginClientContext,
  type PluginComposerPillItemProps,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import { ComposerPill, useToast } from "@getpaseo/plugin/client/ui";
import { type ComponentProps, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { Avviso } from "./client/carica";
import * as corse from "./client/corse";
import { fotocameraNativa, scattaNativo, scegliNativo } from "./client/nativo";
import { ImpostazioniPonte } from "./client/ponte";
import { type Chiave, testi } from "./client/testi";
import { apriFotocamera, scegliDaWeb } from "./client/web";
import { apriRpc, buttaRpc, caricaRpc, inviaRpc, ritiraRpc } from "./shared/scatto";

const web = Platform.OS === "web";
let composersDi: PluginClientContext["composers"];

/** Carica i file sul computer e ne scrive i percorsi nel messaggio, come un drag and drop. */
function useAllega(agentId: string) {
  const carica = useRpc(caricaRpc);
  const butta = useRpc(buttaRpc);
  const apri = useRpc(apriRpc);
  const ritira = useRpc(ritiraRpc);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  return {
    carica,
    butta,
    apri,
    ritira,
    allega: async (...paths: string[]) => {
      // Vale anche se nel frattempo si è passati a un'altra chat.
      const composer = composersDi({ agentId })[0];
      if (!composer) throw new Error("composer non trovato");
      // Uno per riga, perché nei percorsi ci sono degli spazi.
      composer.insertText(paths.length > 1 ? paths.join("\n") + "\n" : paths[0] + " ");
      if (vivo.current) await composer.focus().catch(() => {});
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

/**
 * Pulsante di sola icona. Prima prepara i file (rotella e «Preparo»), poi carica (cerchio che si
 * riempie, percentuale e, se sono più d'uno, quanti sono arrivati), poi mostra una spunta. Se il collegamento cade torna la rotella finché non riprende.
 * Toccato mentre carica mostra la X, poi la spunta rossa di conferma, e al terzo tocco annulla.
 */
function Pulsante(p: {
  agentId: string;
  icona: string;
  titolo: Chiave;
  errore: Chiave;
  scegli: Parameters<typeof corse.avvia>[1]["scegli"];
}) {
  const azioni = useAllega(p.agentId);
  const { t } = useTranslation(testi);
  const toast = useToast();
  const chiave = p.agentId + p.titolo;
  const leggi = () => corse.leggi(chiave);
  const corsa = useSyncExternalStore(corse.ascolta, leggi, leggi);
  const [chiede, setChiede] = useState<null | "annulla" | "conferma">(null);
  useEffect(() => {
    if (!chiede) return;
    const fine = setTimeout(() => setChiede(null), RIPENSA);
    return () => clearTimeout(fine);
  }, [chiede]);

  const errore = (e: unknown, tutti: number, persi: number) => {
    console.error("[scatta-foto]", e);
    toast.error(
      persi < tutti
        ? t("erroreAlcuni", { persi: String(persi), tutti: String(tutti) })
        : t(e instanceof Avviso ? e.chiave : tutti ? "erroreInvio" : p.errore),
    );
  };

  const premi = () => {
    if (!corsa) {
      setChiede(null);
      void corse.avvia(chiave, { scegli: p.scegli, errore, ...azioni });
    }
    // Un tocco per annullare arrivato a file appena finito non deve farne partire un altro.
    else if (corsa.fatta) return;
    else if (!chiede) setChiede("annulla");
    else if (chiede === "annulla") setChiede("conferma");
    else {
      setChiede(null);
      corse.ferma(chiave);
    }
  };

  const percento = corsa?.percento ?? null;
  const conto = corsa && corsa.tutti > 1 ? `${corsa.arrivati}/${corsa.tutti} ` : "";
  const [icona, titolo]: [ComponentProps<typeof ComposerPill>["icon"], Chiave] = !corsa
    ? [p.icona, p.titolo]
    : corsa.fatta
      ? ["Check", p.titolo]
      : chiede === "annulla"
        ? ["X", "annulla"]
        : chiede === "conferma"
          ? [CONFERMA, "confermaAnnulla"]
          : [percento === null || corsa.sospesa ? Rotella : anello(percento), "fermare"];

  return (
    <ComposerPill
      icon={icona}
      label={!corsa || corsa.fatta ? "" : percento === null ? t("preparo") : conto + percento + "%"}
      title={t(titolo)}
      // Senza tornare la promise, altrimenti Paseo spegne il pulsante e non si può più annullare.
      onPress={premi}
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
  composersDi = (chi) => client.composers(chi);
  const togli = client.addComposerPillItem({
    id: "scatta-foto",
    title: testi.message("pillola"),
    Component: Pulsanti,
  });
  const togliPonte = client.addSettingsScreen({
    id: "ponte",
    title: testi.message("pillola"),
    icon: "CloudUpload",
    Component: ImpostazioniPonte,
  });
  return () => {
    togli();
    togliPonte();
    corse.fermaTutte();
  };
}
