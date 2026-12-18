"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from "react";
import { coverFit, drawLips } from "@/lib/client/camera";
import { useT } from "@/lib/client/lang";
import { useFlow } from "@/lib/client/store";
import type { LipFrame } from "@/lib/types";

export interface VideoStageHandle {
  video: HTMLVideoElement | null;
}

/**
 * Видео записи с сеткой губ из сохранённого таймлайна. Губы краснеют на интервалах ошибок (P-3),
 * а при slowOnErrors видео на них замедляется до 0.5×.
 */
export const VideoStage = forwardRef<
  VideoStageHandle,
  {
    src: string;
    frames: LipFrame[];
    errors?: [number, number][];
    slowOnErrors?: boolean;
    forceSlow?: boolean;
    muted?: boolean;
    poster?: string;
    mirror?: boolean;
    loopRange?: [number, number];
    className?: string;
    onTime?: (t: number) => void;
    onEnded?: () => void;
    children?: ReactNode;
  }
>(function VideoStage(
  { src, frames, errors = [], slowOnErrors, forceSlow, muted, poster, mirror = true, loopRange, className = "", onTime, onEnded, children },
  ref,
) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // В демо говорит нарисованный кот: сетку губ рисуем тонко и аккуратно, живому лицу — как раньше.
  const cartoon = useFlow((s) => s.mode) === "demo";
  const props = useRef({ frames, errors, slowOnErrors, forceSlow, loopRange, onTime, cartoon });
  useImperativeHandle(ref, () => ({ video: videoRef.current }), []);

  useEffect(() => {
    props.current = { frames, errors, slowOnErrors, forceSlow, loopRange, onTime, cartoon };
  });

  useEffect(() => {
    let raf = 0;
    // Размер холста — от наблюдателя; кадр перерисовываем, только если что-то изменилось (на паузе — ничего).
    const box = { w: 0, h: 0 };
    let drawn = "";
    const ro = new ResizeObserver(([e]) => {
      box.w = e.contentRect.width;
      box.h = e.contentRect.height;
    });
    if (canvasRef.current) ro.observe(canvasRef.current);
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const v = videoRef.current;
      const canvas = canvasRef.current;
      if (!v || !canvas || !box.w) return;
      const { frames: fr, errors: errs, slowOnErrors: slow, forceSlow: force, loopRange: loop, onTime: cbTime, cartoon: toon } = props.current;
      const t = v.currentTime;
      if (loop && !v.paused && (t >= loop[1] || t < loop[0] - 0.05)) v.currentTime = loop[0];
      const inError = errs.some(([a, b]) => t >= a - 0.05 && t <= b + 0.05);
      const rate = force || (slow && inError) ? 0.5 : 1;
      if (v.playbackRate !== rate) v.playbackRate = rate;
      const key = `${t}|${box.w}|${box.h}|${v.videoWidth}|${inError}|${fr.length}|${toon}`;
      if (key === drawn) return;
      drawn = key;
      cbTime?.(t);

      const rect = { width: box.w, height: box.h };
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(rect.width * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }
      const g = canvas.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, rect.width, rect.height);
      if (!fr.length || !v.videoWidth) return;
      const frame = nearest(fr, t);
      if (!frame?.lips || Math.abs(frame.t - t) > 0.25) return;
      const fit = coverFit(v.videoWidth, v.videoHeight, rect.width, rect.height, mirror);
      if (toon) drawCartoonLips(g, frame.lips, fit, inError);
      else drawLips(g, frame.lips, fit, inError ? "#ff3b30" : "#5ef08a");
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [mirror]);

  return (
    <div className={`relative overflow-hidden rounded-[22px] bg-teal ${className}`}>
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        muted={muted}
        playsInline
        preload="auto"
        onEnded={onEnded}
        className={`absolute inset-0 size-full object-cover ${mirror ? "-scale-x-100" : ""}`}
      />
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 size-full" />
      {children}
    </div>
  );
});

/**
 * Сетка губ для нарисованного кота: тонкий плавный контур чуть снаружи губ (не закрывает рот, как на макете)
 * и шесть маленьких точек, без свечения.
 */
function drawCartoonLips(
  ctx: CanvasRenderingContext2D,
  lips: number[],
  fit: { sx: number; sy: number; ox: number; oy: number; mirror: boolean; width: number },
  error: boolean,
) {
  const n = 20;
  const raw = Array.from({ length: n }, (_, k) => {
    const x = lips[k * 2] * fit.sx + fit.ox;
    return [fit.mirror ? fit.width - x : x, lips[k * 2 + 1] * fit.sy + fit.oy] as const;
  });
  const cx = raw.reduce((s, p) => s + p[0], 0) / n;
  const cy = raw.reduce((s, p) => s + p[1], 0) / n;
  const hw = Math.max(...raw.map((p) => Math.abs(p[0] - cx)));
  // Сомкнутый рот — почти линия: держим «линзу» не ниже трети ширины, чтобы контур обрамлял улыбку, а не лежал на ней.
  const pts = raw.map(([x, y], k) => {
    const lower = k <= 10;
    const tt = lower ? k / 10 : (k - 10) / 10;
    const minDy = 0.34 * hw * Math.sin(Math.PI * tt);
    const dx = (x - cx) * 1.12 + Math.sign(x - cx) * 3;
    const dy = lower ? Math.max(y - cy, minDy) + 3 : Math.min(y - cy, -minDy) - 3;
    return [cx + dx, cy + dy] as const;
  });
  const color = error ? "rgba(255, 96, 84, 0.95)" : "rgba(112, 240, 196, 0.95)";
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.quadraticCurveTo(a[0], a[1], mx, my);
  }
  ctx.closePath();
  ctx.stroke();
  for (const k of [0, 3, 7, 10, 13, 17]) {
    ctx.beginPath();
    ctx.arc(pts[k][0], pts[k][1], 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function nearest(frames: LipFrame[], t: number): LipFrame | undefined {
  let lo = 0,
    hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[lo - 1];
  return b && Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a;
}

export function PlayButton({ playing, onClick, className = "" }: { playing: boolean; onClick: () => void; className?: string }) {
  const t = useT();
  return (
    <button
      onClick={onClick}
      aria-label={playing ? t.common.pause : t.common.play}
      className={`grid size-[72px] place-items-center rounded-full bg-cream text-orange shadow-[0_5px_0_#dccbb5,0_10px_20px_rgb(0_0_0/0.15)] active:translate-y-0.5 ${className}`}
    >
      <svg viewBox="0 0 24 24" className="size-9" aria-hidden>
        {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /> : <path d="M8 5.5v13l11-6.5z" fill="currentColor" />}
      </svg>
    </button>
  );
}

export function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
