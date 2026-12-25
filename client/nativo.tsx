import { type PluginSurfaceProps, useTranslation } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { Alert, Animated, Easing, Image, Linking, Pressable, Text, View } from "react-native";
import { eFoto, type TipoFile, tipoDaNome } from "../shared/scatto";
import { type Chiave, testi } from "./testi";

// Fotocamera nell'app del telefono. I plugin non possono importare moduli nativi, ma l'app di
// Paseo contiene expo-image-picker e lo registra qui. Non è un'API promessa da Paseo: se un
// giorno sparisce, `fotocameraNativa` è falso e la pillola non compare.
const g = globalThis as any;
const picker = () => g.expo?.modules?.ExponentImagePicker;
export const fotocameraNativa = () => typeof picker()?.launchCameraAsync === "function";

type T = (chiave: Chiave) => string;
export type Modo = "foto" | "video";
type File = { id: string; tipo: TipoFile };

export type Azioni = {
  carica: (pezzo: File & { primo: boolean; base64: string }) => Promise<string>;
  invia: (file: File) => Promise<void>;
  allega: (path: string) => Promise<void>;
};

/** rapporto 0 vuol dire che il file non si può mostrare in anteprima, si vede il nome. */
export type Scatto = {
  uri: string;
  tipo: TipoFile;
  video: boolean;
  rapporto: number;
  secondi: number;
  nome?: string;
};

const PEZZO = 768 * 1024; // multiplo di 3, come in web.ts
const MASSIMO = 200 * 1024 * 1024; // il file passa intero dalla memoria del telefono

export function leggiScatto(asset: any): Scatto {
  const video = asset.type === "video";
  const tipo = tipoDaNome(String(asset.uri));
  if (!tipo || eFoto(tipo) === video) throw new Error("formato " + asset.uri);
  return {
    uri: asset.uri,
    video,
    tipo,
    nome: asset.fileName ?? undefined,
    rapporto: asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 3 / 4,
    secondi: Math.round((asset.duration ?? 0) / 1000),
  };
}

/** Apre la fotocamera di sistema. Torna null se la persona annulla o nega il permesso. */
export async function scattaNativo(t: T, modo: Modo): Promise<Scatto | null> {
  const permesso = await picker().requestCameraPermissionsAsync();
  if (!permesso.granted) {
    Alert.alert(t("pillola"), t("permessoNativo"), [
      { text: t("chiudi"), style: "cancel" },
      { text: t("impostazioni"), onPress: () => void Linking.openSettings() },
    ]);
    return null;
  }
  const esito = await picker().launchCameraAsync({
    mediaTypes: [modo === "video" ? "videos" : "images"],
    quality: 0.8, // sotto 1 le foto escono in JPEG, mai in HEIC
    videoMaxDuration: 120,
    videoExportPreset: 6, // H.264 a 720p, circa 60 MB per due minuti
  });
  return esito.canceled || !esito.assets?.[0] ? null : leggiScatto(esito.assets[0]);
}

/** Apre la libreria del telefono. Il selettore di sistema non chiede nessun permesso. */
export async function scegliNativo(): Promise<Scatto | null> {
  const esito = await picker().launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    quality: 0.8,
    videoExportPreset: 6,
  });
  return esito.canceled || !esito.assets?.[0] ? null : leggiScatto(esito.assets[0]);
}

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

/** Carica a pezzi. Torna null se `vivo` dice che il pannello è stato chiuso a metà. */
export async function caricaScatto(
  scatto: Scatto,
  carica: Azioni["carica"],
  avanza: (quota: number) => void,
  vivo: () => boolean,
): Promise<{ file: File; path: string } | null> {
  const blob = await leggiFile(scatto.uri);
  try {
    if (blob.size > MASSIMO) throw new TroppoGrande();
    const file = {
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 8).padEnd(6, "0"),
      tipo: scatto.tipo,
    };
    let path = "";
    for (let da = 0; da < blob.size; da += PEZZO) {
      const pezzo = blob.slice(da, Math.min(da + PEZZO, blob.size));
      path = await carica({ ...file, primo: da === 0, base64: await inBase64(pezzo) });
      if (!vivo()) return null;
      avanza(Math.min(1, (da + PEZZO) / blob.size));
    }
    return { file, path };
  } finally {
    blob.close?.();
  }
}
class TroppoGrande extends Error {}

const tempo = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const morbida = Easing.bezier(0.32, 0.72, 0, 1);

type Theme = PluginSurfaceProps["theme"];

function Tasto(p: {
  icona: string;
  testo: string;
  theme: Theme;
  verde?: boolean;
  fermo: boolean;
  onPress: () => void;
}) {
  const scala = useRef(new Animated.Value(1)).current;
  const vai = (toValue: number) =>
    Animated.spring(scala, { toValue, useNativeDriver: true, speed: 40, bounciness: 4 }).start();
  const colore = p.verde ? "#04210d" : p.theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={p.testo}
      accessibilityState={{ disabled: p.fermo }}
      disabled={p.fermo}
      onPress={p.onPress}
      onPressIn={() => vai(0.96)}
      onPressOut={() => vai(1)}
      style={{ flex: p.verde ? 1.25 : 1 }}
    >
      <Animated.View
        style={{
          height: 52,
          borderRadius: 18,
          borderCurve: "continuous",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          backgroundColor: p.verde ? "#34d57a" : p.theme.colors.surface2,
          opacity: p.fermo ? 0.45 : 1,
          transform: [{ scale: scala }],
        }}
      >
        <Icon name={p.icona} size={20} color={colore} />
        <Text numberOfLines={1} style={{ color: colore, fontSize: 16, fontWeight: "600" }}>
          {p.testo}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** Il foglio dopo lo scatto o la scelta di un file, usato anche nel browser per i file caricati. */
export function Anteprima({
  theme,
  close,
  iniziale,
  azioni,
  daFile,
  ancora,
  compatto,
}: {
  theme: Theme;
  close: () => void;
  iniziale: Scatto;
  azioni: Azioni;
  compatto: boolean;
  daFile: boolean;
  /** Rifà lo scatto o fa scegliere un altro file. */
  ancora: () => Promise<Scatto | null>;
}) {
  const { t } = useTranslation(testi);
  const [scatto, setScatto] = useState(iniziale);
  const [fermo, setFermo] = useState(false);
  const [stato, setStato] = useState<{ testo: string; errore?: boolean } | null>(null);
  const [largo, setLargo] = useState(0);
  const entra = useRef(new Animated.Value(0)).current;
  const quota = useRef(new Animated.Value(0)).current;
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  useEffect(() => {
    entra.setValue(0);
    Animated.spring(entra, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 5 }).start();
  }, [entra, scatto]);

  const avanza = (toValue: number) =>
    Animated.timing(quota, { toValue, duration: 280, easing: morbida, useNativeDriver: true }).start();

  const rifai = async () => {
    setStato(null);
    try {
      const nuovo = await ancora();
      if (nuovo && vivo.current) setScatto(nuovo);
    } catch (e) {
      console.error("[scatta-foto]", e);
      if (vivo.current) setStato({ testo: t(daFile ? "erroreFile" : "erroreNativo"), errore: true });
    }
  };

  const consegna = async (azione: "allega" | "invia") => {
    setFermo(true);
    setStato({ testo: t("carico") });
    quota.setValue(0);
    try {
      const fatto = await caricaScatto(scatto, azioni.carica, avanza, () => vivo.current);
      if (!fatto) return;
      if (azione === "invia") await azioni.invia(fatto.file);
      else await azioni.allega(fatto.path);
      if (!vivo.current) return;
      setStato({ testo: t(azione === "invia" ? "inviato" : "allegato") });
      setTimeout(() => vivo.current && close(), 700);
    } catch (e) {
      console.error("[scatta-foto]", e);
      if (!vivo.current) return;
      quota.setValue(0);
      setStato({ testo: t(e instanceof TroppoGrande ? "troppoGrande" : "erroreInvio"), errore: true });
      setFermo(false);
    }
  };

  // La cornice prende la forma della foto, così una foto orizzontale non ha fasce vuote.
  const senzaAnteprima = scatto.video || !scatto.rapporto;
  const altezza = senzaAnteprima ? 180 : Math.min(300, largo ? largo / scatto.rapporto : 300);
  return (
    <View style={{ padding: 16, gap: 8, minWidth: compatto ? undefined : 380 }}>
      <Animated.View
        onLayout={(e) => setLargo(e.nativeEvent.layout.width)}
        style={{
          height: altezza,
          borderRadius: 24,
          borderCurve: "continuous",
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          backgroundColor: theme.colors.surface2,
          opacity: entra,
          transform: [{ scale: entra.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }],
        }}
      >
        {senzaAnteprima ? (
          <>
            <Icon name={scatto.video ? "Video" : "Image"} size={40} color={theme.colors.foreground} />
            <Text
              numberOfLines={1}
              style={{
                paddingHorizontal: 16,
                color: theme.colors.foreground,
                fontSize: scatto.secondi ? 24 : 16,
                fontWeight: "600",
                fontVariant: ["tabular-nums"],
              }}
            >
              {scatto.secondi ? tempo(scatto.secondi) : scatto.nome}
            </Text>
          </>
        ) : (
          <Image
            accessibilityLabel={t("foto")}
            source={{ uri: scatto.uri }}
            resizeMode="contain"
            style={{ height: altezza, aspectRatio: scatto.rapporto, maxWidth: "100%" }}
          />
        )}
        <Animated.View
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            width: largo,
            height: 4,
            backgroundColor: "#34d57a",
            opacity: fermo ? 1 : 0,
            transform: [
              { translateX: quota.interpolate({ inputRange: [0, 1], outputRange: [-largo, 0] }) },
            ],
          }}
        />
      </Animated.View>
      <Text
        accessibilityLiveRegion="polite"
        style={{
          minHeight: 20,
          textAlign: "center",
          fontSize: 14,
          lineHeight: 20,
          color: stato?.errore ? theme.colors.foreground : theme.colors.foregroundMuted,
        }}
      >
        {stato?.testo ?? ""}
      </Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Tasto theme={theme} fermo={fermo} icona={daFile ? "Images" : "RotateCcw"} testo={t(daFile ? "cambia" : "rifai")} onPress={rifai} />
        <Tasto theme={theme} fermo={fermo} icona="Paperclip" testo={t("allega")} onPress={() => consegna("allega")} />
        <Tasto theme={theme} fermo={fermo} icona="ArrowUp" testo={t("invia")} verde onPress={() => consegna("invia")} />
      </View>
    </View>
  );
}
