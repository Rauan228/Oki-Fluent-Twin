"use client";

import { pickVideoMime } from "./camera";

// Ролик «до → после» 9:16 (S-1): Canvas + MediaRecorder в реальном времени, звук через WebAudio.

const W = 720;
const H = 1280;
const INK = "#4a2511";
const CREAM = "#fdf5ea";

export interface ClipInput {
  origUrl: string;
  origRange: [number, number];
  /** Липсинк-видео двойника; если нет — показываем исходное видео под голос двойника. */
  twinVideoUrl?: string;
  twinAudioUrl: string;
  twinRange?: [number, number];
  subtitle: string;
  mirror: boolean;
  siteUrl: string;
  /** Speaking Type для финального кадра: «Я — Рэпер · FMBH. А ты кто?». */
  typeTag?: { code: string; name: string };
  /** Подписи кадров на языке интерфейса (словарь clip + «До»/«После»). */
  text: ClipText;
  onProgress?: (p: number) => void;
}

export interface ClipText {
  before: string;
  after: string;
  /** Финальный кадр без типа — две строки. */
  endTitle: string[];
  typeLine: (name: string) => string;
  typeAsk: string;
}

export interface ClipResult {
  blob: Blob;
  url: string;
  mime: string;
  poster: string;
}

async function localUrl(url: string): Promise<string> {
  if (url.startsWith("blob:") || url.startsWith("data:") || url.startsWith("/")) return url;
  // Удалённые медиа скачиваем заранее, чтобы canvas не стал «грязным» (CORS).
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error(`fetch ${res.status}`);
  return URL.createObjectURL(await res.blob());
}

function loadMedia<T extends HTMLMediaElement>(el: T, src: string): Promise<T> {
  return new Promise((resolve, reject) => {
    el.preload = "auto";
    el.src = src;
    el.onloadeddata = () => resolve(el);
    el.onerror = () => reject(new Error(`media ${src}`));
    el.load();
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function pill(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, bg = CREAM, color = INK, align: "left" | "center" = "left") {
  g.font = `800 ${size}px Nunito, ui-rounded, sans-serif`;
  const tw = g.measureText(text).width;
  const px = size * 0.75;
  const w = tw + px * 2;
  const h = size * 1.7;
  const left = align === "center" ? x - w / 2 : x;
  g.fillStyle = bg;
  roundRect(g, left, y, w, h, h / 2);
  g.fill();
  g.fillStyle = color;
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.fillText(text, left + px, y + h / 2 + 1);
}

function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function drawCover(g: CanvasRenderingContext2D, v: HTMLVideoElement, mirror: boolean) {
  const s = Math.max(W / v.videoWidth, H / v.videoHeight);
  const w = v.videoWidth * s;
  const h = v.videoHeight * s;
  g.save();
  if (mirror) {
    g.translate(W, 0);
    g.scale(-1, 1);
  }
  g.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
  g.restore();
}

function drawPanel(g: CanvasRenderingContext2D, v: HTMLVideoElement, label: string, subtitle: string, ai: boolean, mirror: boolean, tint: string) {
  g.fillStyle = tint;
  g.fillRect(0, 0, W, H);
  if (v.videoWidth) drawCover(g, v, mirror);
  pill(g, label, 40, 48, 44);
  g.font = "900 54px Nunito, ui-rounded, sans-serif";
  g.textAlign = "right";
  g.textBaseline = "top";
  g.fillStyle = "#fff";
  g.shadowColor = "rgba(0,0,0,.35)";
  g.shadowBlur = 12;
  g.fillText("Oki", W - 40, 50);
  g.shadowBlur = 0;
  g.font = "800 50px Nunito, ui-rounded, sans-serif";
  const lines = wrap(g, subtitle, W - 160);
  const boxH = lines.length * 62 + 56;
  const boxY = H - boxH - (ai ? 150 : 90);
  g.fillStyle = "rgba(253,245,234,.96)";
  roundRect(g, 50, boxY, W - 100, boxH, 44);
  g.fill();
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "top";
  lines.forEach((l, i) => g.fillText(l, W / 2, boxY + 28 + i * 62));
  if (ai) pill(g, "AI-generated", W / 2, H - 120, 30, CREAM, INK, "center");
}

function fitFont(g: CanvasRenderingContext2D, text: string, weight: number, size: number, maxW: number) {
  let s = size;
  do {
    g.font = `${weight} ${s}px Nunito, ui-rounded, sans-serif`;
    s -= 2;
  } while (g.measureText(text).width > maxW && s > 24);
}

function drawEnd(g: CanvasRenderingContext2D, art: HTMLImageElement | null, site: string, text: ClipText, typeTag?: ClipInput["typeTag"]) {
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#1a9ff0");
  grad.addColorStop(1, "#7fd0fb");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  if (art) {
    const s = W / art.width;
    g.drawImage(art, 0, H - art.height * s, W, art.height * s);
  }
  pill(g, "Oki", W / 2, 90, 64, CREAM, "#ff6a0a", "center");
  if (typeTag) {
    // Финальный кадр с типом: тип — повод спросить друга «а ты кто?».
    g.fillStyle = CREAM;
    roundRect(g, 60, 230, W - 120, 300, 50);
    g.fill();
    g.fillStyle = INK;
    g.textAlign = "center";
    g.textBaseline = "top";
    const line = text.typeLine(typeTag.name);
    fitFont(g, line, 900, 58, W - 180);
    g.fillText(line, W / 2, 262);
    pill(g, typeTag.code, W / 2, 342, 44, "#ff6a0a", "#fff", "center");
    g.fillStyle = INK;
    g.textAlign = "center";
    g.textBaseline = "top";
    fitFont(g, text.typeAsk, 800, 34, W - 180);
    g.fillText(text.typeAsk, W / 2, 448);
    pill(g, site, W / 2, 560, 36, CREAM, INK, "center");
    return;
  }
  g.fillStyle = CREAM;
  roundRect(g, 60, 250, W - 120, 220, 50);
  g.fill();
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "top";
  // Длина строк зависит от языка: шрифт подбираем по самой длинной.
  const longest = text.endTitle.reduce((a, b) => (b.length > a.length ? b : a), "");
  fitFont(g, longest, 900, 62, W - 180);
  text.endTitle.slice(0, 2).forEach((l, i) => g.fillText(l, W / 2, 290 + i * 72));
  pill(g, site, W / 2, 510, 36, CREAM, INK, "center");
}

async function playUntil(el: HTMLMediaElement, from: number, to: number, onFrame: () => void) {
  el.currentTime = from;
  await new Promise<void>((r) => {
    el.onseeked = () => r();
    setTimeout(r, 400);
  });
  await el.play();
  await new Promise<void>((resolve) => {
    const tick = () => {
      onFrame();
      if (el.currentTime >= to || el.ended) {
        el.pause();
        resolve();
      } else requestAnimationFrame(tick);
    };
    tick();
  });
}

export async function composeClip(input: ClipInput): Promise<ClipResult> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const audio = new AudioContext();
  const dest = audio.createMediaStreamDestination();

  const orig = await loadMedia(document.createElement("video"), await localUrl(input.origUrl));
  orig.playsInline = true;
  audio.createMediaElementSource(orig).connect(dest);

  let twinVideo: HTMLVideoElement | null = null;
  if (input.twinVideoUrl) {
    try {
      twinVideo = await loadMedia(document.createElement("video"), await localUrl(input.twinVideoUrl));
      twinVideo.playsInline = true;
      audio.createMediaElementSource(twinVideo).connect(dest);
    } catch {
      twinVideo = null;
    }
  }
  let twinAudio: HTMLAudioElement | null = null;
  if (!twinVideo) {
    twinAudio = await loadMedia(new Audio(), await localUrl(input.twinAudioUrl));
    audio.createMediaElementSource(twinAudio).connect(dest);
  }
  const art = await loadImage("/img/endcard.webp").catch(() => null);
  await document.fonts?.ready;

  const mime = pickVideoMime();
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 3_000_000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));

  const [o0, o1] = input.origRange;
  const twinLen = input.twinRange ? input.twinRange[1] - input.twinRange[0] : Math.min(twinAudio?.duration || 6, 8);
  const total = o1 - o0 + twinLen + 2.5;
  const started = performance.now();
  const progress = () => input.onProgress?.(Math.min(0.99, (performance.now() - started) / 1000 / total));

  // Первый кадр до старта записи — чтобы ролик не начинался с чёрного.
  drawPanel(g, orig, input.text.before, input.subtitle, false, input.mirror, "#87e0db");
  let poster = "";
  rec.start(250);

  await playUntil(orig, o0, o1, () => {
    drawPanel(g, orig, input.text.before, input.subtitle, false, input.mirror, "#87e0db");
    if (!poster && orig.currentTime > (o0 + o1) / 2) poster = posterOf(orig, input.mirror);
    progress();
  });

  if (twinVideo) {
    const [t0, t1] = input.twinRange ?? [0, twinVideo.duration];
    await playUntil(twinVideo, t0, t1, () => {
      drawPanel(g, twinVideo!, input.text.after, input.subtitle, true, input.mirror, "#fde48d");
      progress();
    });
  } else {
    orig.muted = true;
    const [t0, t1] = input.twinRange ?? [0, twinLen];
    orig.currentTime = o0;
    void orig.play();
    await playUntil(twinAudio!, t0, t1, () => {
      if (orig.currentTime >= o1) orig.currentTime = o0;
      drawPanel(g, orig, input.text.after, input.subtitle, true, input.mirror, "#fde48d");
      progress();
    });
    orig.pause();
  }

  const endStart = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      drawEnd(g, art, input.siteUrl, input.text, input.typeTag);
      progress();
      if (performance.now() - endStart > 2500) resolve();
      else requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop();
  await stopped;
  void audio.close();
  const type = (rec.mimeType || mime || "video/webm").split(";")[0];
  const blob = new Blob(chunks, { type });
  input.onProgress?.(1);
  return { blob, url: URL.createObjectURL(blob), mime: type, poster: poster || posterOf(orig, input.mirror) };
}

/** Маленькое JPEG-превью кадра для карточки челленджа (~20–40 КБ). */
function posterOf(v: HTMLVideoElement, mirror: boolean): string {
  const c = document.createElement("canvas");
  c.width = 360;
  c.height = 270;
  const g = c.getContext("2d")!;
  const s = Math.max(c.width / v.videoWidth, c.height / v.videoHeight);
  const w = v.videoWidth * s;
  const h = v.videoHeight * s;
  if (mirror) {
    g.translate(c.width, 0);
    g.scale(-1, 1);
  }
  g.drawImage(v, (c.width - w) / 2, (c.height - h) / 2, w, h);
  return c.toDataURL("image/jpeg", 0.72);
}
