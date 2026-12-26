import { openExternalUrl, type PluginSurfaceProps, useRpc, useTranslation } from "@getpaseo/plugin/client";
import { copyText, SettingsAction, SettingsCard, SettingsInput, SettingsRow, SettingsSection, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Text } from "react-native";
import { collegaRpc, ponteRpc } from "../shared/scatto";
import { testi } from "./testi";

// Cloudflare copia la cartella relay/ del repository pubblico nell'account di chi preme, senza passare da un terminale.
const CREA =
  "https://deploy.workers.cloudflare.com/?url=https://github.com/themattvision/paseo-scatta-foto/tree/main/relay";
const ERRORI = {
  indirizzo: "ponteErroreIndirizzo",
  chiave: "ponteErroreChiave",
  assente: "ponteErroreAssente",
} as const;

/** Il ponte per caricare in secondo piano, tutto facoltativo. Senza, il plugin funziona lo stesso. */
export function ImpostazioniPonte({ theme }: PluginSurfaceProps) {
  const { t } = useTranslation(testi);
  const toast = useToast();
  const chiedi = useRpc(ponteRpc);
  const collega = useRpc(collegaRpc);
  const [indirizzo, setIndirizzo] = useState("");
  const stato = useQuery({ queryKey: ["ponte"], queryFn: () => chiedi({}) });
  const prova = useMutation({
    mutationFn: (dove: string) => collega({ indirizzo: dove }),
    onSuccess: ({ esito }) => {
      if (esito === "ok") toast.show(t("ponteOk"));
      void stato.refetch();
    },
    onError: () => toast.error(t("erroreInvio")),
  });
  const esito = prova.data?.esito;
  const { origin, proprio, chiave } = stato.data ?? {};

  return (
    <SettingsSection title={t("ponte")}>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: theme.fontSize?.base ?? 14, lineHeight: 20, marginBottom: 16 }}>
        {t("pontePerche")}
      </Text>
      {origin ? (
        <SettingsCard>
          {proprio ? (
            <SettingsAction
              label={origin.replace("https://", "")}
              hint={t("ponteAttivo")}
              actionLabel={t("ponteScollega")}
              disabled={prova.isPending}
              onPress={() => prova.mutate("")}
            />
          ) : (
            <SettingsRow label={origin.replace("https://", "")} hint={t("ponteScambio")} />
          )}
        </SettingsCard>
      ) : (
        <SettingsCard>
          <SettingsAction
            label={t("ponteChiave")}
            hint={t("ponteChiaveNota")}
            actionLabel={t("copia")}
            disabled={!chiave}
            onPress={() =>
              void copyText(chiave ?? "").then(
                () => toast.show(t("copiata")),
                () => toast.error(t("erroreInvio")),
              )
            }
          />
          <SettingsAction
            label={t("ponteCrea")}
            hint={t("ponteCreaNota")}
            actionLabel={t("ponteApri")}
            onPress={() => void openExternalUrl(CREA)}
          />
          <SettingsInput
            label={t("ponteIndirizzo")}
            hint={t("ponteIndirizzoNota")}
            placeholder="paseo-upload-relay.example.workers.dev"
            error={esito && esito in ERRORI ? t(ERRORI[esito as keyof typeof ERRORI]) : undefined}
            onChangeText={setIndirizzo}
          />
          <SettingsAction
            label={t("ponteProva")}
            actionLabel={t(prova.isPending ? "ponteProvo" : "ponteCollega")}
            disabled={prova.isPending || !indirizzo.trim()}
            onPress={() => prova.mutate(indirizzo)}
          />
        </SettingsCard>
      )}
    </SettingsSection>
  );
}
