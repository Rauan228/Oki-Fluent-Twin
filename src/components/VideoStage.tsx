"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from "react";
import { coverFit, drawLips } from "@/lib/client/camera";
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
  const props = useRef({ frames, errors, slowOnErrors, forceSlow, loopRange, onTime });
  useImperativeHandle(ref, () => ({ video: videoRef.current }), []);

  useEffect(() => {
    props.current = { frames, errors, slowOnErrors, forceSlow, loopRange, onTime };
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
      const { frames: fr, errors: errs, slowOnErrors: slow, forceSlow: force, loopRange: loop, onTime: cbTime } = props.current;
      const t = v.currentTime;
      if (loop && !v.paused && (t >= loop[1] || t < loop[0] - 0.05)) v.currentTime = loop[0];
      const inError = errs.some(([a, b]) => t >= a - 0.05 && t <= b + 0.05);
      const rate = force || (slow && inError) ? 0.5 : 1;
      if (v.playbackRate !== rate) v.playbackRate = rate;
      const key = `${t}|${box.w}|${box.h}|${v.videoWidth}|${inError}|${fr.length}`;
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
      drawLips(g, frame.lips, fit, inError ? "#ff3b30" : "#5ef08a");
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
  return (
    <button
      onClick={onClick}
      aria-label={playing ? "Пауза" : "Смотреть"}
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
