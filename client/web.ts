import { Platform } from "react-native";
import { scattoSuono } from "./scatto-suono";

// Callback verso il client del plugin.
// onInvia: salva e manda subito la foto all'agente.
// onAllega: salva la foto e incolla il percorso del file nel messaggio (come un drag and drop).
export type AzioniFoto = {
  onInvia: (dataUrl: string) => Promise<void>;
  onAllega: (dataUrl: string) => Promise<void>;
};

// Fotocamera come pannello raccolto al centro, sopra la chat.
export async function apriFotocamera(azioni: AzioniFoto): Promise<void> {
  if (Platform.OS !== "web") return;
  const g = globalThis as any;
  const d = g.document;
  const nav = g.navigator;
  if (!d || !nav?.mediaDevices?.getUserMedia) return;

  let stream: any = null;
  let dataUrl: string | null = null;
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
    .sf-shutter:active .sf-shutter-in { transform: scale(0.84); background: #e2e2e2; }
    .sf-btn { transition: transform 0.14s ${dolce}, filter 0.2s ${dolce}, background 0.2s ${dolce}; }
    .sf-btn:hover { filter: brightness(1.08); }
    .sf-btn:active { transform: scale(0.97); }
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
  const titolo = d.createElement("div");
  titolo.textContent = "Scatta foto";
  titolo.style.cssText = "font-size:19px;font-weight:650;flex:1;letter-spacing:-0.02em;color:#f5f5f7;";
  const timer = icoBtn(icoTimer, "Timer tre secondi");
  const chiudi = icoBtn(icoChiudi, "Chiudi");
  top.appendChild(titolo);
  top.appendChild(timer);
  top.appendChild(chiudi);

  // Riga per scegliere la fotocamera, menu a tendina piu tasto per cambiare.
  const camRow = d.createElement("div");
  camRow.style.cssText = "display:flex;align-items:center;gap:10px;";
  const selWrap = d.createElement("div");
  selWrap.style.cssText = "position:relative;flex:1;min-width:0;";
  const camere = d.createElement("select");
  camere.className = "sf-sel";
  camere.setAttribute("aria-label", "Scegli la fotocamera");
  camere.style.cssText =
    "width:100%;padding:12px 40px 12px 14px;border-radius:13px;background:rgba(255,255,255,0.06);" +
    "color:#ececed;border:1px solid rgba(255,255,255,0.12);font-size:14px;font-weight:500;cursor:pointer;" +
    "appearance:none;-webkit-appearance:none;text-overflow:ellipsis;transition:background 0.2s " + dolce + ",border-color 0.2s " + dolce + ";";
  const chevron = d.createElement("div");
  chevron.innerHTML = icoChevron;
  chevron.style.cssText = "position:absolute;right:12px;top:50%;transform:translateY(-50%);color:#9a9aa5;pointer-events:none;";
  selWrap.appendChild(camere);
  selWrap.appendChild(chevron);
  const flip = icoBtn(icoFlip, "Cambia fotocamera");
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
  const flash = d.createElement("div");
  flash.style.cssText = "position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;";
  const conto = d.createElement("div");
  conto.style.cssText =
    "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;" +
    "font-size:120px;font-weight:700;color:#fff;text-shadow:0 2px 40px rgba(0,0,0,0.55);pointer-events:none;";
  stage.appendChild(video);
  stage.appendChild(anteprima);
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
  scattaBtn.setAttribute("aria-label", "Scatta");
  scattaBtn.style.cssText =
    "width:74px;height:74px;flex:none;border-radius:999px;border:none;background:transparent;" +
    "padding:0;position:relative;cursor:pointer;";
  const scattaRing = d.createElement("span");
  scattaRing.className = "sf-shutter-ring";
  scattaRing.style.cssText = "position:absolute;inset:0;border-radius:999px;border:4px solid #fff;transition:box-shadow 0.2s " + dolce + ";";
  const scattaIn = d.createElement("span");
  scattaIn.className = "sf-shutter-in";
  scattaIn.style.cssText =
    "position:absolute;inset:6px;border-radius:999px;background:#fff;transition:transform 0.16s " + dolce + ",background 0.16s " + dolce + ";";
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
  const btnRifai = btnAzione("Rifai", icoRifai, false);
  const btnAllega = btnAzione("Allega", icoAllega, false);
  const btnInvia = btnAzione("Invia", icoInvia, true);

  const modoScatto = () => {
    barra.innerHTML = "";
    barra.appendChild(scattaBtn);
  };
  const modoScelta = () => {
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
    stopStream();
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
    stopStream();
    const vincoli = {
      video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" },
      audio: false,
    };
    stream = await nav.mediaDevices.getUserMedia(vincoli);
    video.srcObject = stream;
  };

  const elencaCamere = async () => {
    const dispositivi = await nav.mediaDevices.enumerateDevices();
    camList = dispositivi
      .filter((x: any) => x.kind === "videoinput")
      .map((x: any, i: number) => ({ id: x.deviceId, nome: x.label || "Fotocamera " + (i + 1) }));
    camIdx = 0;
    aggiornaCamere();
    if (camList.length && camList[0].id) {
      try { await avvia(camList[0].id); } catch {}
    }
  };

  const cattura = () => {
    const w = video.videoWidth,
      h = video.videoHeight;
    if (!w || !h) return false;
    const canvas = d.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, w, h);
    dataUrl = canvas.toDataURL("image/png");
    anteprima.src = dataUrl;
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

  const congela = () => {
    try { suono.currentTime = 0; suono.play().catch(() => {}); } catch {}
    flash.style.animation = "none";
    void flash.offsetWidth;
    flash.style.animation = "sfFlash 0.5s " + dolce;
    if (!cattura()) { msg.textContent = "La fotocamera non è ancora pronta."; return; }
    setTimeout(() => {
      video.style.display = "none";
      anteprima.style.display = "block";
      msg.textContent = "";
      modoScelta();
    }, 110);
  };

  const scatta = async () => {
    if (occupato) return;
    if (!video.videoWidth) { msg.textContent = "La fotocamera non è ancora pronta."; return; }
    occupato = true;
    scattaBtn.disabled = true;
    if (timerOn) await contoAllaRovescia();
    congela();
    occupato = false;
    scattaBtn.disabled = false;
  };

  timer.addEventListener("click", () => {
    timerOn = !timerOn;
    timer.classList.toggle("sf-on", timerOn);
    msg.textContent = timerOn ? "Timer tre secondi attivo" : "Timer spento";
    setTimeout(() => { if (!dataUrl) msg.textContent = ""; }, 1200);
  });
  camere.addEventListener("change", () => {
    camIdx = camere.selectedIndex;
    avvia(camList[camIdx].id).catch((e: any) => (msg.textContent = "Errore fotocamera " + (e?.name || "")));
  });
  flip.addEventListener("click", () => {
    if (camList.length < 2) return;
    camIdx = (camIdx + 1) % camList.length;
    camere.selectedIndex = camIdx;
    avvia(camList[camIdx].id).catch((e: any) => (msg.textContent = "Errore fotocamera " + (e?.name || "")));
  });
  chiudi.addEventListener("click", termina);
  scattaBtn.addEventListener("click", scatta);

  btnRifai.addEventListener("click", () => {
    dataUrl = null;
    anteprima.style.display = "none";
    video.style.display = "block";
    msg.textContent = "";
    modoScatto();
  });

  btnAllega.addEventListener("click", async () => {
    if (!dataUrl) return;
    btnAllega.disabled = true;
    btnInvia.disabled = true;
    msg.textContent = "Aggiungo al messaggio...";
    try {
      await azioni.onAllega(dataUrl);
      msg.textContent = "Foto aggiunta al messaggio, chiudo.";
      setTimeout(termina, 900);
    } catch (e: any) {
      msg.textContent = "Non riesco ad allegarla (" + (e?.message || "errore") + ")";
      btnAllega.disabled = false;
      btnInvia.disabled = false;
    }
  });

  btnInvia.addEventListener("click", async () => {
    if (!dataUrl) return;
    btnInvia.disabled = true;
    btnAllega.disabled = true;
    msg.textContent = "Invio in corso...";
    try {
      await azioni.onInvia(dataUrl);
      msg.textContent = "Foto inviata, chiudo.";
      setTimeout(termina, 900);
    } catch (e: any) {
      msg.textContent = "Errore nell'invio (" + (e?.message || "") + ")";
      btnInvia.disabled = false;
      btnAllega.disabled = false;
    }
  });

  aggiornaCamere();
  try {
    await avvia();
    await elencaCamere();
  } catch (e: any) {
    msg.textContent = "Non riesco ad accedere alla fotocamera (" + (e?.name || "errore") + ")";
  }
}
