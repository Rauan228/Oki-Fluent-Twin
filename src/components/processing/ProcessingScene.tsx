"use client";

import type { CSSProperties } from "react";
import type { PhraseId } from "@/lib/types";
import s from "./scene.module.css";

// Иллюстрация экрана обработки. Сцена следует за этапом конвейера: слушаем → разбираем → двойник → готово.
// Картинка следующей сцены монтируется заранее (скрытой), остальные — только когда до них дошло.

export const SCENES = ["listen", "analyze", "twin", "done"] as const;
export type SceneId = (typeof SCENES)[number];

const SRC: Record<SceneId, string> = {
  listen: "/img/processing/listen.webp",
  analyze: "/img/processing/analyze.webp",
  twin: "/img/processing/twin.webp",
  done: "/img/processing/done.webp",
};

const SOUNDS: Record<PhraseId, [string, string]> = { wv: ["/w/", "/v/"], th: ["/θ/", "/ð/"] };

export function ProcessingScene({ scene, live, phraseId, className = "" }: { scene: SceneId; live: boolean; phraseId: PhraseId; className?: string }) {
  const at = SCENES.indexOf(scene);
  return (
    <div className={`${s.stage} ${className}`} aria-hidden data-testid="processing-scene" data-scene={scene}>
      {SCENES.map((id, i) => (
        <div key={id} className={s.halo} data-scene={id} data-on={i === at ? "" : undefined} />
      ))}
      {SCENES.map((id, i) =>
        // Прошедшие сцены остаются в DOM, чтобы уйти кроссфейдом; дальше следующей не грузим.
        i <= at + 1 ? (
          <div
            key={id}
            className={s.layer}
            data-scene={id}
            data-pos={i === at ? "on" : i < at ? "past" : "next"}
            data-live={live && i === at ? "" : undefined}
          >
            <img src={SRC[id]} alt="" className={s.cat} decoding="async" fetchPriority={i === at ? "high" : "low"} />
            {id === "listen" && <ListenFx />}
            {id === "analyze" && <AnalyzeFx sounds={SOUNDS[phraseId]} />}
            {id === "twin" && <TwinFx />}
            {id === "done" && <DoneFx />}
          </div>
        ) : null,
      )}
    </div>
  );
}

const pos = (left: string, top: string, delay = 0, extra: CSSProperties = {}): CSSProperties => ({
  left,
  top,
  animationDelay: `${delay}s`,
  ...extra,
});

function Note({ style, double }: { style: CSSProperties; double?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={s.note} style={style} fill="currentColor">
      {double ? (
        <path d="M9 4.5 20 2v13.2a3 3 0 1 1-2-2.8V6.3l-7 1.6v9.3a3 3 0 1 1-2-2.8z" />
      ) : (
        <path d="M12 3h7v4h-5v10a3.5 3.5 0 1 1-2-3.2z" />
      )}
    </svg>
  );
}

function ListenFx() {
  return (
    <>
      <span className={`${s.wave} ${s.waveR}`} />
      <span className={`${s.wave} ${s.waveR}`} style={{ animationDelay: "1.2s" }} />
      <span className={`${s.wave} ${s.waveL}`} style={{ animationDelay: "0.6s" }} />
      <span className={`${s.wave} ${s.waveL}`} style={{ animationDelay: "1.8s" }} />
      <Note style={pos("84%", "34%", 0)} />
      <Note style={pos("3%", "34%", 1.3, { color: "#87e0db" })} double />
      <Note style={pos("70%", "13%", 2.4, { color: "#87e0db" })} />
    </>
  );
}

function AnalyzeFx({ sounds }: { sounds: [string, string] }) {
  return (
    <>
      <span className={s.lens} />
      <span className={s.screen} />
      <span className={s.bubble} style={pos("70%", "22%", 0.2)}>
        {sounds[0]}
      </span>
      <span className={s.bubble} style={pos("80%", "71%", 1.9)}>
        {sounds[1]}
      </span>
    </>
  );
}

function Spark({ style }: { style: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={s.spark} style={style} fill="currentColor">
      <path d="M12 0c.9 6.4 2.6 8.6 12 12-9.4 3.4-11.1 5.6-12 12-.9-6.4-2.6-8.6-12-12C9.4 8.6 11.1 6.4 12 0z" />
    </svg>
  );
}

function TwinFx() {
  return (
    <>
      <span className={s.mirror} style={{ left: "51%", top: "24%", width: "41%", height: "71%" }} />
      <Spark style={pos("92%", "40%", 0.3)} />
      <Spark style={pos("40%", "16%", 0.9, { color: "#fff" })} />
      <Spark style={pos("6%", "28%", 1.4)} />
      <Spark style={pos("2%", "60%", 0.6, { color: "#fff" })} />
    </>
  );
}

const CONFETTI = ["#ff6a0a", "#87e0db", "#fde48d", "#c9a7ff", "#2f9e44", "#ff8a1f", "#7fd0fb", "#ffd84a"];

function DoneFx() {
  return (
    <>
      {CONFETTI.flatMap((c, i) =>
        [0, 1].map((k) => {
          const a = ((i * 2 + k) / 16) * Math.PI * 2;
          const r = 34 + ((i + k) % 3) * 8;
          return (
            <span
              key={`${i}-${k}`}
              className={s.confetti}
              style={
                {
                  background: c,
                  animationDelay: `${k * 0.08}s`,
                  "--dx": `${Math.cos(a) * r}cqw`,
                  "--dy": `${Math.sin(a) * r * 0.8}cqw`,
                  "--rot": `${(i % 2 ? 1 : -1) * (180 + i * 40)}deg`,
                } as CSSProperties
              }
            />
          );
        }),
      )}
    </>
  );
}
