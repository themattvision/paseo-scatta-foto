import { Alert, Linking } from "react-native";
import { eFoto, tipoDaNome } from "../shared/scatto";
import { Avviso, type DaCaricare, type Scelto } from "./carica";
import type { Chiave } from "./testi";

// Fotocamera e libreria nell'app del telefono. I plugin non possono importare moduli nativi, ma
// l'app di Paseo contiene expo-image-picker e lo registra qui. Non è un'API promessa da Paseo:
// se un giorno sparisce, `fotocameraNativa` è falso e i pulsanti non compaiono.
const g = globalThis as any;
const picker = () => g.expo?.modules?.ExponentImagePicker;
export const fotocameraNativa = () => typeof picker()?.launchCameraAsync === "function";

export type Modo = "foto" | "video";

// Alleggerire senza rimpicciolire (scelta di Matteo). Il preset 3 dà un MP4 alla risoluzione originale, con
// peso quasi uguale: a pari risoluzione iOS non sa fare di meglio (28,2 MB prima e dopo, 35,6 in HEVC).
// TRAPPOLA: il preset 0, che copia il file com'è, fa chiedere a iOS l'accesso a tutta la libreria.
// Le foto le alleggerisce `alleggerisci`: con quality sotto 1 il selettore lascia intatte le HEIC.
const QUALITA = { quality: 1, videoExportPreset: 3 };

/** Fa della foto un JPEG a grandezza piena, circa a metà peso. Se il modulo manca o fallisce torna null. */
async function alleggerisci(uri: string): Promise<Scelto | null> {
  const modulo = g.expo?.modules?.ExpoImageManipulator;
  if (typeof modulo?.manipulate !== "function") return null;
  try {
    const lavoro = modulo.manipulate(uri);
    const foto = await lavoro.renderAsync();
    const esito = await foto.saveAsync({ format: "jpeg", compress: 0.5 });
    lavoro.release?.();
    foto.release?.();
    return { uri: esito.uri, tipo: "jpg" };
  } catch (e) {
    console.warn("[scatta-foto] foto non alleggerita", e);
    return null;
  }
}

const leggi = (esito: any): DaCaricare[] =>
  (esito.canceled ? [] : (esito.assets ?? [])).map((asset: any) => ({
    peso: asset.fileSize || 1_000_000,
    async prepara() {
      const tipo = tipoDaNome(String(asset.uri));
      if (!tipo || eFoto(tipo) === (asset.type === "video")) throw new Avviso("erroreFile");
      // Le GIF restano come sono, altrimenti perdono l'animazione.
      const leggera = eFoto(tipo) && tipo !== "gif" ? await alleggerisci(asset.uri) : null;
      return leggera ?? { uri: asset.uri, tipo };
    },
  }));

/** Apre la fotocamera di sistema. Torna un elenco vuoto se la persona annulla o nega il permesso. */
export async function scattaNativo(t: (c: Chiave) => string, modo: Modo): Promise<DaCaricare[]> {
  const permesso = await picker().requestCameraPermissionsAsync();
  if (!permesso.granted) {
    Alert.alert(t("pillola"), t("permessoNativo"), [
      { text: t("chiudi"), style: "cancel" },
      { text: t("impostazioni"), onPress: () => void Linking.openSettings() },
    ]);
    return [];
  }
  return leggi(
    await picker().launchCameraAsync({
      mediaTypes: [modo === "video" ? "videos" : "images"],
      videoMaxDuration: 120,
      ...QUALITA,
    }),
  );
}

/** Apre la libreria del telefono. Il selettore di sistema non chiede nessun permesso. */
export const scegliNativo = async (): Promise<DaCaricare[]> =>
  leggi(
    await picker().launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      orderedSelection: true, // arrivano nell'ordine in cui si toccano
      selectionLimit: 20,
      ...QUALITA,
    }),
  );
