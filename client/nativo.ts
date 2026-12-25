import { Alert, Linking } from "react-native";
import { eFoto, type TipoFile, tipoDaNome } from "../shared/scatto";
import type { Chiave } from "./testi";

// Fotocamera e libreria nell'app del telefono. I plugin non possono importare moduli nativi, ma
// l'app di Paseo contiene expo-image-picker e lo registra qui. Non è un'API promessa da Paseo:
// se un giorno sparisce, `fotocameraNativa` è falso e i pulsanti non compaiono.
const g = globalThis as any;
const picker = () => g.expo?.modules?.ExponentImagePicker;
export const fotocameraNativa = () => typeof picker()?.launchCameraAsync === "function";

export type Modo = "foto" | "video";
/** Un file scelto o appena scattato, non ancora caricato. */
export type Scelto = { uri: string; tipo: TipoFile };
export type Pezzo = { id: string; tipo: TipoFile; primo: boolean; base64: string };

const PEZZO = 768 * 1024; // multiplo di 3, come in web.ts
const MASSIMO = 200 * 1024 * 1024; // il file passa intero dalla memoria del telefono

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

async function leggi(esito: any): Promise<Scelto | null> {
  const asset = esito.canceled ? null : esito.assets?.[0];
  if (!asset) return null;
  const tipo = tipoDaNome(String(asset.uri));
  if (!tipo || eFoto(tipo) === (asset.type === "video")) throw new Error("formato " + asset.uri);
  // Le GIF restano come sono, altrimenti perdono l'animazione.
  const leggera = eFoto(tipo) && tipo !== "gif" ? await alleggerisci(asset.uri) : null;
  return leggera ?? { uri: asset.uri, tipo };
}

/** Apre la fotocamera di sistema. Torna null se la persona annulla o nega il permesso. */
export async function scattaNativo(t: (c: Chiave) => string, modo: Modo): Promise<Scelto | null> {
  const permesso = await picker().requestCameraPermissionsAsync();
  if (!permesso.granted) {
    Alert.alert(t("pillola"), t("permessoNativo"), [
      { text: t("chiudi"), style: "cancel" },
      { text: t("impostazioni"), onPress: () => void Linking.openSettings() },
    ]);
    return null;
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
export const scegliNativo = async (): Promise<Scelto | null> =>
  leggi(await picker().launchImageLibraryAsync({ mediaTypes: ["images", "videos"], ...QUALITA }));

/** XMLHttpRequest e non fetch, perché su file:// funziona sia su iOS sia su Android. */
const leggiFile = (uri: string) =>
  new Promise<any>((ok, no) => {
    const r = new g.XMLHttpRequest();
    r.onload = () => (r.response?.size > 0 ? ok(r.response) : no(new Error("file vuoto")));
    r.onerror = () => no(new Error("file illeggibile"));
    r.responseType = "blob";
    r.open("GET", uri);
    r.send();
  });

const inBase64 = (blob: any) =>
  new Promise<string>((ok, no) => {
    const f = new g.FileReader();
    f.onload = () => ok(String(f.result).split(",")[1] ?? "");
    f.onerror = () => no(f.error);
    f.readAsDataURL(blob);
  });

/** Un errore già scritto per la persona, da mostrare così com'è. */
export class Avviso extends Error {
  constructor(readonly chiave: Chiave) {
    super(chiave);
  }
}

/** Carica un file a pezzi e torna il suo percorso sul computer. `avanza` riceve da 0 a 100, `butta` toglie il pezzo già arrivato. */
export async function caricaFile(
  { uri, tipo }: Scelto,
  carica: (pezzo: Pezzo) => Promise<string>,
  butta: (file: Pick<Pezzo, "id" | "tipo">) => Promise<unknown>,
  avanza: (percento: number) => void,
  vivo: () => boolean,
): Promise<string> {
  avanza(0);
  const blob = await leggiFile(uri);
  try {
    if (blob.size > MASSIMO) throw new Avviso("troppoGrande");
    const id = Date.now() + "-" + Math.random().toString(36).slice(2, 8).padEnd(6, "0");
    try {
      let path = "";
      for (let da = 0; da < blob.size; da += PEZZO) {
        const pezzo = blob.slice(da, Math.min(da + PEZZO, blob.size));
        path = await carica({ id, tipo, primo: da === 0, base64: await inBase64(pezzo) });
        if (!vivo()) throw new Avviso("interrotto");
        avanza(Math.min(100, Math.round(((da + PEZZO) / blob.size) * 100)));
      }
      return path;
    } catch (e) {
      // Annullato o caduto a metà: sul computer non deve restare un file rotto.
      void butta({ id, tipo }).catch(() => {});
      throw e;
    }
  } finally {
    blob.close?.();
  }
}
