"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { coverFit, detect, drawLips, getAudioContext, lipsCenter, loadLandmarker, type Detection } from "@/lib/client/camera";
import { ghostShape } from "@/lib/visemes";

/**
 * Живая фронталка с сеткой губ (L-1). onFrame получает каждый кадр трекинга — запись копит таймлайн (L-2).
 * ghost — полупрозрачная эталонная визема поверх губ (L-4).
 */
export function LiveCamera({
  stream,
  onFrame,
  onLevel,
  ghost,
  className = "",
  children,
}: {
  stream: MediaStream;
  onFrame?: (d: Detection | null, now: number) => void;
  onLevel?: (level: number) => void;
  ghost?: string;
  className?: string;
  children?: ReactNode;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cb = useRef({ onFrame, onLevel, ghost });
  const [status, setStatus] = useState<"loading" | "ready" | "noface" | "error">("loading");

  useEffect(() => {
    cb.current = { onFrame, onLevel, ghost };
  });

  useEffect(() => {
    const video = videoRef.current!;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    let raf = 0;
    let alive = true;
    let lastTs = 0;
    let missed = 0;

    // Уровень звука для индикатора (R-2).
    const ctx = getAudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    const src = ctx.createMediaStreamSource(stream);
    src.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);

    loadLandmarker()
      .then((lm) => {
        if (!alive) return;
        setStatus("ready");
        const loop = () => {
          if (!alive) return;
          raf = requestAnimationFrame(loop);
          const now = performance.now();
          analyser.getByteTimeDomainData(buf);
          let peak = 0;
          for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
          cb.current.onLevel?.(Math.min(1, peak / 64));
          // ~24 FPS анализа: на слабых телефонах держим UI отзывчивым (ТЗ §7).
          if (now - lastTs < 40 || video.readyState < 2) return;
          lastTs = now;
          let d: Detection | null = null;
          try {
            d = detect(lm, video, now);
          } catch {
            d = null;
          }
          missed = d ? 0 : missed + 1;
          setStatus((s) => (missed > 20 ? "noface" : s === "noface" && d ? "ready" : s));
          cb.current.onFrame?.(d, now);
          paint(d);
        };
        loop();
      })
      .catch(() => alive && setStatus("error"));

    function paint(d: Detection | null) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(rect.width * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }
      const g = canvas.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, rect.width, rect.height);
      if (!d) return;
      const fit = coverFit(video.videoWidth, video.videoHeight, rect.width, rect.height, true);
      const ghostId = cb.current.ghost;
      if (ghostId) {
        const c = lipsCenter(d.lips);
        const shape = ghostShape(ghostId);
        const mw = c.w * fit.sx;
        const cx = fit.width - (c.x * fit.sx + fit.ox);
        const cy = c.y * fit.sy + fit.oy;
        g.save();
        g.globalAlpha = 0.85;
        g.setLineDash([6, 6]);
        g.lineWidth = 3;
        g.strokeStyle = "#ffffff";
        g.fillStyle = "rgba(255,255,255,0.18)";
        g.beginPath();
        g.ellipse(cx, cy, mw * shape.rx, mw * shape.ry, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.restore();
      }
      drawLips(g, d.lips, fit, "#5ef08a");
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      src.disconnect();
    };
  }, [stream]);

  return (
    <div className={`relative overflow-hidden rounded-[22px] bg-teal ${className}`}>
      <video ref={videoRef} muted playsInline className="absolute inset-0 size-full -scale-x-100 object-cover" />
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 size-full" />
      {status !== "ready" && (
        <div className="absolute inset-x-3 top-3 rounded-full bg-ink/70 px-3 py-1.5 text-center text-[14px] font-bold text-white">
          {status === "loading" && "Включаем трекинг губ…"}
          {status === "noface" && "Не видим лицо — подвинься ближе к камере"}
          {status === "error" && "Трекинг губ недоступен на этом устройстве — разбор будет только по звуку"}
        </div>
      )}
      {children}
    </div>
  );
}

export function LevelMeter({ level }: { level: number }) {
  const bars = 16;
  const on = Math.round(level * bars * 1.4);
  return (
    <div className="flex items-center gap-3 rounded-full bg-ink/70 px-4 py-2.5">
      <svg viewBox="0 0 24 24" className="size-6 shrink-0 text-white" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
      <div className="flex flex-1 items-center gap-[5px]">
        {Array.from({ length: bars }, (_, i) => (
          <span key={i} className={`h-6 flex-1 rounded-full transition-colors duration-75 ${i < on ? "bg-[#5ef08a]" : "bg-white/20"}`} />
        ))}
      </div>
    </div>
  );
}
