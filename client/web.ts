import { Platform } from "react-native";
import { eFoto, type TipoFile, tipoDaNome } from "../shared/scatto";
import { LATO, type Scelto } from "./nativo";
import { scattoSuono } from "./scatto-suono";
import type { Chiave } from "./testi";

type File = { id: string; tipo: TipoFile };

// Callback verso il client del plugin. carica manda un pezzo e torna il percorso del file sul daemon,
// poi invia lo consegna subito all'agente, allega incolla il percorso nel messaggio.
export type Azioni = {
  modo: "foto" | "video"; // quello con cui si apre, poi si cambia dal selettore
  t: (chiave: Chiave) => string;
  carica: (pezzo: File & { primo: boolean; base64: string }) => Promise<string>;
  invia: (file: File) => Promise<void>;
  allega: (path: string) => Promise<void>;
};

// Multiplo di 3, così ogni pezzo in base64 si decodifica da solo.
const PEZZO = 768 * 1024;
// shortcut: due minuti, circa 60 MB. Oltre serve un caricamento che riprende dopo un'interruzione.
const DURATA_MAX = 120;

/** Riduce la foto prima di caricarla. Torna null se il browser non la apre (HEIC) o se non ci guadagna. */
async function alleggerisci(file: any): Promise<any> {
  const g = globalThis as any;
  try {
    const foto = await g.createImageBitmap(file);
    const scala = Math.min(1, LATO / Math.max(foto.width, foto.height));
    const tela = g.document.createElement("canvas");
    tela.width = Math.round(foto.width * scala);
    tela.height = Math.round(foto.height * scala);
    const c = tela.getContext("2d");
    c.fillStyle = "#fff"; // il JPEG non ha trasparenza
    c.fillRect(0, 0, tela.width, tela.height);
    c.drawImage(foto, 0, 0, tela.width, tela.height);
    foto.close();
    const blob: any = await new Promise((ok) => tela.toBlob(ok, "image/jpeg", 0.8));
    return blob && blob.size < file.size ? blob : null;
  } catch {
    return null;
  }
}

/**
 * Fa scegliere una foto o un video dal computer. Va chiamata subito al clic, prima di ogni await.
 * shortcut: i browser prima del 2023 non avvisano se si annulla, il pulsante resta in attesa fino al ricaricamento.
 */
export function scegliDaWeb(): Promise<Scelto | null> {
  const g = globalThis as any;
  const input = g.document.createElement("input");
  input.type = "file";
  input.accept = "image/*,video/*";
  return new Promise((ok, no) => {
    input.oncancel = () => ok(null);
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return ok(null);
      const tipo = tipoDaNome(file.name);
      if (!tipo) return no(new Error("formato " + file.name));
      const leggera = eFoto(tipo) && tipo !== "gif" ? await alleggerisci(file) : null;
      ok({ uri: g.URL.createObjectURL(leggera ?? file), tipo: leggera ? "jpg" : tipo });
    };
    input.click();
  });
}

// Fotocamera come pannello raccolto al centro, sopra la chat.
export async function apriFotocamera({ modo: iniziale, t, carica, invia, allega }: Azioni): Promise<void> {
  if (Platform.OS !== "web") return;
  const g = globalThis as any;
  const d = g.document;
  const nav = g.navigator;
  if (!d || !nav?.mediaDevices?.getUserMedia) return;

  let stream: any = null;
  let chiuso = false;
  let giro = 0; // cresce a ogni avvio o chiusura, così uno stream arrivato tardi viene spento
  let scatto: { blob: any; tipo: TipoFile } | null = null;
  let modo = iniziale;
  let recorder: any = null;
  let orologio: any = null;
  let urlVideo = "";
  let occupato = false;
  let timerOn = false;
  let camList: { id: string; nome: string }[] = [];
  let camIdx = 0;

  const dolce = "cubic-bezier(0.4, 0, 0.2, 1)";
  const molla = "cubic-bezier(0.22, 1, 0.36, 1)";

  const svg = (corpo: string, lato = 20) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:${lato}px;height:${lato}px;display:block;flex:none">${corpo}</svg>`;
  const icoChiudi = svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');
  const icoTimer = svg('<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="12" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>');
  const icoFlip = svg('<path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/><path d="M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5"/><circle cx="12" cy="12" r="3"/><path d="m18 22-3-3 3-3"/><path d="m6 2 3 3-3 3"/>');
  const icoRifai = svg('<path d="M3 2v6h6"/><path d="M21 12A9 9 0 0 0 6 5.3L3 8"/>', 18);
  const icoAllega = svg('<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>', 18);
  const icoInvia = svg('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>', 18);
  const icoChevron = svg('<path d="m6 9 6 6 6-6"/>', 18);

  const style = d.createElement("style");
  style.textContent = `
    @keyframes sfPop { 0% { opacity: 0; transform: scale(0.45); } 30% { opacity: 1; } 100% { opacity: 0; transform: scale(1.4); } }
    @keyframes sfFlash { 0% { opacity: 0; } 8% { opacity: 0.9; } 100% { opacity: 0; } }
    @keyframes sfSu { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
    .sf-ico { -webkit-tap-highlight-color: transparent; transition: transform 0.14s ${dolce}, background 0.2s ${dolce}, color 0.2s ${dolce}; }
    .sf-ico:hover { background: rgba(255,255,255,0.14); }
    .sf-ico:active { transform: scale(0.9); }
    .sf-ico.sf-on { background: rgba(255,251,0,0.16); color: #fffb00; box-shadow: inset 0 0 0 1.5px #fffb00; }
    .sf-shutter { transition: transform 0.14s ${dolce}; }
    .sf-shutter:hover .sf-shutter-ring { box-shadow: 0 0 0 2px rgba(255,255,255,0.25); }
    .sf-shutter:active { transform: scale(0.94); }
    .sf-shutter-in { background: #fff; border-radius: 999px; }
    .sf-shutter:active .sf-shutter-in { transform: scale(0.84); background: #e2e2e2; }
    .sf-btn { transition: transform 0.14s ${dolce}, filter 0.2s ${dolce}, background 0.2s ${dolce}; }
    .sf-btn:hover { filter: brightness(1.08); }
    .sf-btn:active { transform: scale(0.97); }
    .sf-ico:disabled, .sf-seg button:disabled, .sf-sel:disabled, .sf-btn:disabled { opacity: 0.4; cursor: default; }
    .sf-seg { position: relative; display: grid; grid-template-columns: 1fr 1fr; padding: 3px; border-radius: 999px; background: rgba(255,255,255,0.08); }
    .sf-seg button { position: relative; height: 34px; padding: 0 clamp(10px, 3.6vw, 18px); border: none; background: none; border-radius: 999px; font: inherit; font-size: 14px; font-weight: 600; letter-spacing: -0.01em; color: #a6a6b0; cursor: pointer; transition: color 0.25s ${dolce}, opacity 0.2s ${dolce}; }
    .sf-seg button[aria-pressed="true"] { color: #f5f5f7; }
    .sf-seg-dito { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc(50% - 3px); border-radius: 999px; background: rgba(255,255,255,0.18); transition: transform 0.4s ${molla}; }
    .sf-seg.sf-video .sf-seg-dito { transform: translateX(100%); }
    .sf-shutter.sf-video .sf-shutter-in { background: #ff3b30; }
    .sf-shutter.sf-video:active .sf-shutter-in { background: #e0342a; }
    .sf-shutter.sf-rec .sf-shutter-in { transform: scale(0.5); border-radius: 14px; }
    .sf-tempo { position: absolute; top: 12px; left: 50%; display: flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,0.55); color: #fff; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; opacity: 0; transform: translate(-50%, -8px); transition: opacity 0.25s ${dolce}, transform 0.35s ${molla}; pointer-events: none; }
    .sf-tempo::before { content: ""; width: 8px; height: 8px; border-radius: 999px; background: #ff3b30; }
    .sf-tempo.sf-on { opacity: 1; transform: translate(-50%, 0); }
    .sf-sel:hover { background: rgba(255,255,255,0.1); }
    .sf-sel:focus { outline: none; border-color: rgba(255,255,255,0.28); }
  `;
  d.head.appendChild(style);

  // Sfondo scuro sfocato dietro al pannello.
  const root = d.createElement("div");
  root.style.cssText =
    "position:fixed;inset:0;z-index:2147483000;background:rgba(6,6,10,0.62);" +
    "backdrop-filter:blur(24px) saturate(1.2);-webkit-backdrop-filter:blur(24px) saturate(1.2);" +
    "display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;" +
    "font-family:-apple-system,system-ui,sans-serif;opacity:0;transition:opacity 0.28s " + dolce + ";";

  // Pannello di vetro.
  const card = d.createElement("div");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", t("titolo"));
  card.style.cssText =
    "width:100%;max-width:540px;display:flex;flex-direction:column;gap:16px;box-sizing:border-box;" +
    "background:linear-gradient(180deg,#20202a,#131319);" +
    "border:1px solid rgba(255,255,255,0.1);border-radius:28px;padding:20px;" +
    "box-shadow:0 1px 0 rgba(255,255,255,0.06) inset,0 44px 120px rgba(0,0,0,0.65);" +
    "transform:scale(0.96);opacity:0;transition:transform 0.4s " + molla + ",opacity 0.3s " + dolce + ";";

  const icoBtn = (html: string, etichetta: string) => {
    const b = d.createElement("button");
    b.className = "sf-ico";
    b.innerHTML = html;
    b.setAttribute("aria-label", etichetta);
    b.setAttribute("title", etichetta);
    b.style.cssText =
      "width:40px;height:40px;flex:none;border-radius:999px;border:none;background:rgba(255,255,255,0.08);" +
      "color:#ececed;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;";
    return b;
  };

  // Intestazione.
  const top = d.createElement("div");
  top.style.cssText = "display:flex;align-items:center;gap:8px;";
  const seg = d.createElement("div");
  seg.className = "sf-seg";
  const dito = d.createElement("span");
  dito.className = "sf-seg-dito";
  seg.appendChild(dito);
  const segBtn = (m: "foto" | "video") => {
    const b = d.createElement("button");
    b.textContent = t(m);
    b.addEventListener("click", () => cambiaModo(m));
    seg.appendChild(b);
    return b;
  };
  const segFoto = segBtn("foto");
  const segVideo = segBtn("video");
  const vuoto = d.createElement("div");
  vuoto.style.cssText = "flex:1;";
  const timer = icoBtn(icoTimer, t("timer"));
  const chiudi = icoBtn(icoChiudi, t("chiudi"));
  top.appendChild(seg);
  top.appendChild(vuoto);
  top.appendChild(timer);
  top.appendChild(chiudi);

  // Riga per scegliere la fotocamera, menu a tendina piu tasto per cambiare.
  const camRow = d.createElement("div");
  camRow.style.cssText = "display:flex;align-items:center;gap:10px;";
  const selWrap = d.createElement("div");
  selWrap.style.cssText = "position:relative;flex:1;min-width:0;";
  const camere = d.createElement("select");
  camere.className = "sf-sel";
  camere.setAttribute("aria-label", t("scegliCamera"));
  camere.style.cssText =
    "width:100%;padding:12px 40px 12px 14px;border-radius:13px;background:rgba(255,255,255,0.06);" +
    "color:#ececed;border:1px solid rgba(255,255,255,0.12);font-size:14px;font-weight:500;cursor:pointer;" +
    "appearance:none;-webkit-appearance:none;text-overflow:ellipsis;transition:background 0.2s " + dolce + ",border-color 0.2s " + dolce + ";";
  const chevron = d.createElement("div");
  chevron.innerHTML = icoChevron;
  chevron.style.cssText = "position:absolute;right:12px;top:50%;transform:translateY(-50%);color:#9a9aa5;pointer-events:none;";
  selWrap.appendChild(camere);
  selWrap.appendChild(chevron);
  const flip = icoBtn(icoFlip, t("cambiaCamera"));
  flip.style.width = "46px";
  flip.style.height = "46px";
  camRow.appendChild(selWrap);
  camRow.appendChild(flip);

  // Riquadro video.
  const stage = d.createElement("div");
  stage.style.cssText =
    "position:relative;width:100%;aspect-ratio:4/3;background:#000;border-radius:18px;overflow:hidden;" +
    "border:1px solid rgba(255,255,255,0.08);box-shadow:0 10px 30px rgba(0,0,0,0.4);";
  const video = d.createElement("video");
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true;
  video.setAttribute("playsinline", "");
  video.style.cssText = "width:100%;height:100%;object-fit:cover;display:block;transform:scaleX(-1);";
  const anteprima = d.createElement("img");
  anteprima.style.cssText = "width:100%;height:100%;object-fit:cover;display:none;";
  const riproduci = d.createElement("video");
  riproduci.controls = true;
  riproduci.playsInline = true;
  riproduci.setAttribute("playsinline", "");
  riproduci.style.cssText = "width:100%;height:100%;object-fit:contain;display:none;";
  const tempo = d.createElement("div");
  tempo.className = "sf-tempo";
  const flash = d.createElement("div");
  flash.style.cssText = "position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;";
  const conto = d.createElement("div");
  conto.style.cssText =
    "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;" +
    "font-size:120px;font-weight:700;color:#fff;text-shadow:0 2px 40px rgba(0,0,0,0.55);pointer-events:none;";
  stage.appendChild(video);
  stage.appendChild(anteprima);
  stage.appendChild(riproduci);
  stage.appendChild(tempo);
  stage.appendChild(flash);
  stage.appendChild(conto);

  const msg = d.createElement("div");
  msg.style.cssText = "text-align:center;font-size:13.5px;min-height:17px;color:#9a9aa5;";

  // Comandi sotto il video.
  const barra = d.createElement("div");
  barra.style.cssText = "display:flex;align-items:center;justify-content:center;gap:10px;min-height:74px;";

  // Scatto tondo, anello bianco con cerchio pieno.
  const scattaBtn = d.createElement("button");
  scattaBtn.className = "sf-shutter";
  scattaBtn.setAttribute("aria-label", t("scatta"));
  scattaBtn.style.cssText =
    "width:74px;height:74px;flex:none;border-radius:999px;border:none;background:transparent;" +
    "padding:0;position:relative;cursor:pointer;";
  const scattaRing = d.createElement("span");
  scattaRing.className = "sf-shutter-ring";
  scattaRing.style.cssText = "position:absolute;inset:0;border-radius:999px;border:4px solid #fff;transition:box-shadow 0.2s " + dolce + ";";
  const scattaIn = d.createElement("span");
  scattaIn.className = "sf-shutter-in";
  scattaIn.style.cssText =
    "position:absolute;inset:6px;transition:transform 0.3s " + molla + ",border-radius 0.3s " + molla + ",background 0.2s " + dolce + ";";
  scattaBtn.appendChild(scattaRing);
  scattaBtn.appendChild(scattaIn);

  const btnAzione = (testo: string, ico: string, primario: boolean) => {
    const b = d.createElement("button");
    b.className = "sf-btn";
    b.innerHTML = ico + `<span>${testo}</span>`;
    const base =
      "flex:1;height:50px;border-radius:14px;border:none;font-size:15px;font-weight:600;cursor:pointer;" +
      "display:flex;align-items:center;justify-content:center;gap:8px;letter-spacing:-0.01em;";
    if (primario) {
      b.style.cssText = base +
        "flex:1.25;background:linear-gradient(180deg,#3ee085,#22bd66);color:#04210d;" +
        "box-shadow:0 8px 22px rgba(34,189,102,0.35),inset 0 1px 0 rgba(255,255,255,0.35);";
    } else {
      b.style.cssText = base +
        "background:rgba(255,255,255,0.08);color:#f0f0f2;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.1);";
    }
    return b;
  };
  const btnRifai = btnAzione(t("rifai"), icoRifai, false);
  const btnAllega = btnAzione(t("allega"), icoAllega, false);
  const btnInvia = btnAzione(t("invia"), icoInvia, true);

  const blocca = (fermo: boolean) => {
    [segFoto, segVideo, timer, camere, flip].forEach((b) => (b.disabled = fermo));
  };
  const modoScatto = () => {
    blocca(false);
    barra.innerHTML = "";
    barra.appendChild(scattaBtn);
  };
  const modoScelta = () => {
    blocca(true);
    barra.innerHTML = "";
    [btnRifai, btnAllega, btnInvia].forEach((b) => {
      b.disabled = false;
      b.style.animation = "none";
      void b.offsetWidth;
      b.style.animation = "sfSu 0.4s " + molla + " both";
      barra.appendChild(b);
    });
  };

  card.appendChild(top);
  card.appendChild(camRow);
  card.appendChild(stage);
  card.appendChild(barra);
  card.appendChild(msg);
  root.appendChild(card);
  d.body.appendChild(root);
  modoScatto();

  requestAnimationFrame(() => {
    root.style.opacity = "1";
    card.style.transform = "scale(1)";
    card.style.opacity = "1";
  });

  const termina = () => {
    chiuso = true;
    giro++;
    clearInterval(orologio);
    if (recorder) recorder.onstop = null;
    if (recorder?.state === "recording") recorder.stop();
    stopStream();
    riproduci.pause();
    if (urlVideo) g.URL.revokeObjectURL(urlVideo);
    root.style.opacity = "0";
    card.style.transform = "scale(0.96)";
    card.style.opacity = "0";
    setTimeout(() => {
      if (root.parentNode) root.parentNode.removeChild(root);
      if (style.parentNode) style.parentNode.removeChild(style);
    }, 300);
  };

  function stopStream() {
    if (stream) {
      stream.getTracks().forEach((t: any) => t.stop());
      stream = null;
    }
  }

  const aggiornaCamere = () => {
    camere.innerHTML = "";
    camList.forEach((c) => {
      const o = d.createElement("option");
      o.value = c.id;
      o.textContent = c.nome;
      o.style.cssText = "background:#1b1b22;color:#ececed;";
      camere.appendChild(o);
    });
    camere.selectedIndex = camIdx;
    camRow.style.display = camList.length ? "flex" : "none";
    flip.style.display = camList.length > 1 ? "flex" : "none";
  };

  const avvia = async (deviceId?: string) => {
    if (chiuso) return; // chiuso mentre il browser chiedeva il permesso
    stopStream();
    const mio = ++giro;
    // Riquadro 4 a 3 come l'anteprima, a risoluzione alta perché l'agente legga anche le scritte.
    const formato = { width: { ideal: 1440 }, height: { ideal: 1080 } };
    const camera = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" };
    const chiedi = (audio: boolean) =>
      nav.mediaDevices.getUserMedia({ video: { ...camera, ...formato }, audio });
    let nuovo: any;
    let muto = false;
    try {
      nuovo = await chiedi(modo === "video");
    } catch (e) {
      if (modo !== "video") throw e;
      nuovo = await chiedi(false);
      muto = true;
    }
    if (mio !== giro) {
      nuovo.getTracks().forEach((x: any) => x.stop());
      return;
    }
    stream = nuovo;
    video.srcObject = stream;
    msg.textContent = muto ? t("senzaMicrofono") : "";
  };

  const erroreCamera = (e: any) => {
    const desktop = /Electron/i.test(nav.userAgent || "");
    const chiave: Chiave =
      e?.name === "NotAllowedError"
        ? desktop ? "erroreDesktop" : "errorePermesso"
        : e?.name === "NotFoundError" ? "erroreAssente" : "erroreCamera";
    msg.textContent = t(chiave);
  };

  function cambiaModo(m: "foto" | "video") {
    if (m === modo) return;
    modo = m;
    disegnaModo();
    avvia(camList[camIdx]?.id).catch(erroreCamera);
  }
  const disegnaModo = () => {
    const v = modo === "video";
    seg.classList.toggle("sf-video", v);
    scattaBtn.classList.toggle("sf-video", v);
    segFoto.setAttribute("aria-pressed", String(!v));
    segVideo.setAttribute("aria-pressed", String(v));
    scattaBtn.setAttribute("aria-label", t(v ? "registra" : "scatta"));
  };

  const elencaCamere = async () => {
    const dispositivi = await nav.mediaDevices.enumerateDevices();
    camList = dispositivi
      .filter((x: any) => x.kind === "videoinput")
      .map((x: any, i: number) => ({ id: x.deviceId, nome: x.label || t("camera") + " " + (i + 1) }));
    camIdx = 0;
    aggiornaCamere();
    if (camList.length && camList[0].id) {
      try { await avvia(camList[0].id); } catch {}
    }
  };

  const cattura = async () => {
    const w = video.videoWidth,
      h = video.videoHeight;
    if (!w || !h) return false;
    const canvas = d.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    // Solo l'anteprima dal vivo è specchiata: il file esce dritto, così l'agente legge le scritte.
    ctx.drawImage(video, 0, 0, w, h);
    anteprima.src = canvas.toDataURL("image/jpeg", 0.85);
    const blob = await new Promise<any>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
    if (!blob) return false;
    scatto = { blob, tipo: "jpg" };
    return true;
  };

  const suono = new g.Audio(scattoSuono);
  suono.preload = "auto";

  const contoAllaRovescia = () =>
    new Promise<void>((risolvi) => {
      let n = 3;
      const passo = () => {
        conto.textContent = String(n);
        conto.style.animation = "none";
        void conto.offsetWidth;
        conto.style.animation = "sfPop 0.7s " + molla + " both";
        n -= 1;
        if (n >= 1) setTimeout(passo, 600);
        else setTimeout(() => { conto.textContent = ""; risolvi(); }, 600);
      };
      passo();
    });

  const congela = async () => {
    try { suono.currentTime = 0; suono.play().catch(() => {}); } catch {}
    flash.style.animation = "none";
    void flash.offsetWidth;
    flash.style.animation = "sfFlash 0.5s " + dolce;
    if (!(await cattura())) { msg.textContent = t("nonPronta"); return; }
    setTimeout(() => {
      video.style.display = "none";
      anteprima.style.display = "block";
      msg.textContent = "";
      modoScelta();
    }, 110);
  };

  // AAC per primo, perché Chrome da solo mette Opus nell'mp4 e QuickTime può non leggerlo.
  const mimeVideo = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4", "video/webm"].find((m) => g.MediaRecorder?.isTypeSupported(m));
  if (!mimeVideo) seg.style.visibility = "hidden";

  const registra = () => {
    const pezzi: any[] = [];
    recorder = new g.MediaRecorder(stream, { mimeType: mimeVideo, videoBitsPerSecond: 4_000_000 });
    recorder.ondataavailable = (e: any) => { if (e.data.size) pezzi.push(e.data); };
    recorder.onstop = () => {
      clearInterval(orologio);
      tempo.classList.remove("sf-on");
      scattaBtn.classList.remove("sf-rec");
      scattaBtn.setAttribute("aria-label", t("registra"));
      if (!pezzi.length) { blocca(false); msg.textContent = t("erroreRegistra"); return; }
      const blob = new g.Blob(pezzi, { type: mimeVideo });
      scatto = { blob, tipo: mimeVideo?.startsWith("video/mp4") ? "mp4" : "webm" };
      urlVideo = g.URL.createObjectURL(blob);
      // #t mostra subito il primo fotogramma anche su Safari per iPhone.
      riproduci.src = urlVideo + "#t=0.001";
      video.style.display = "none";
      riproduci.style.display = "block";
      modoScelta();
    };
    recorder.start(1000);
    const inizio = Date.now();
    const segna = () => {
      const s = Math.floor((Date.now() - inizio) / 1000);
      tempo.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      if (s >= DURATA_MAX && recorder.state === "recording") recorder.stop();
    };
    segna();
    orologio = setInterval(segna, 250);
    blocca(true);
    tempo.classList.add("sf-on");
    scattaBtn.classList.add("sf-rec");
    scattaBtn.setAttribute("aria-label", t("ferma"));
  };

  const scatta = async () => {
    if (recorder?.state === "recording") { recorder.stop(); return; }
    if (occupato) return;
    if (!stream || !video.videoWidth) { msg.textContent = t("nonPronta"); return; }
    occupato = true;
    scattaBtn.disabled = true;
    blocca(true);
    const mio = giro;
    if (timerOn) await contoAllaRovescia();
    if (mio === giro) {
      try {
        if (modo === "video") registra();
        else await congela();
      } catch {
        blocca(false);
        msg.textContent = t("erroreRegistra");
      }
    }
    occupato = false;
    scattaBtn.disabled = false;
  };

  timer.addEventListener("click", () => {
    timerOn = !timerOn;
    timer.classList.toggle("sf-on", timerOn);
    msg.textContent = t(timerOn ? "timerOn" : "timerOff");
    setTimeout(() => { if (!scatto) msg.textContent = ""; }, 1200);
  });
  camere.addEventListener("change", () => {
    camIdx = camere.selectedIndex;
    avvia(camList[camIdx].id).catch(erroreCamera);
  });
  flip.addEventListener("click", () => {
    if (camList.length < 2) return;
    camIdx = (camIdx + 1) % camList.length;
    camere.selectedIndex = camIdx;
    avvia(camList[camIdx].id).catch(erroreCamera);
  });
  chiudi.addEventListener("click", termina);
  scattaBtn.addEventListener("click", scatta);

  btnRifai.addEventListener("click", () => {
    scatto = null;
    anteprima.style.display = "none";
    riproduci.pause();
    riproduci.removeAttribute("src");
    riproduci.style.display = "none";
    if (urlVideo) { g.URL.revokeObjectURL(urlVideo); urlVideo = ""; }
    video.style.display = "block";
    msg.textContent = "";
    modoScatto();
  });

  const inBase64 = (blob: any) =>
    new Promise<string>((ok, no) => {
      const f = new g.FileReader();
      f.onload = () => ok(String(f.result).split(",")[1] ?? "");
      f.onerror = () => no(f.error);
      f.readAsDataURL(blob);
    });

  const consegna = async (azione: "allega" | "invia") => {
    if (!scatto) return;
    const { blob, tipo } = scatto;
    const bottoni = [btnRifai, btnAllega, btnInvia];
    bottoni.forEach((b) => (b.disabled = true));
    const file = { id: Date.now() + "-" + Math.random().toString(36).slice(2, 8).padEnd(6, "0"), tipo };
    const mio = giro;
    try {
      let path = "";
      for (let da = 0; da < blob.size; da += PEZZO) {
        msg.textContent = t("carico") + " " + Math.round((da / blob.size) * 100) + "%";
        path = await carica({ ...file, primo: da === 0, base64: await inBase64(blob.slice(da, da + PEZZO)) });
        if (mio !== giro) return; // pannello chiuso a metà: niente parte
      }
      if (azione === "invia") await invia(file);
      else await allega(path);
      msg.textContent = t(azione === "invia" ? "inviato" : "allegato");
      setTimeout(termina, 900);
    } catch (e) {
      console.error("[scatta-foto]", e);
      msg.textContent = t("erroreInvio");
      bottoni.forEach((b) => (b.disabled = false));
    }
  };
  btnAllega.addEventListener("click", () => consegna("allega"));
  btnInvia.addEventListener("click", () => consegna("invia"));

  disegnaModo();
  aggiornaCamere();
  try {
    await avvia();
    await elencaCamere();
  } catch (e: any) {
    erroreCamera(e);
  }
}
