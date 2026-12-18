"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Btn, Icon, MockBadge, Screen, Spinner, DemoBadge } from "@/components/ui";
import { PlayButton, VideoStage, type VideoStageHandle } from "@/components/VideoStage";
import { playClip, stopAudio } from "@/lib/client/audio";
import { useT } from "@/lib/client/lang";
import { requestLang } from "@/lib/client/pipeline";
import { noteLang, noteTwinPlay } from "@/lib/client/speakingType";
import { flow, useFlow } from "@/lib/client/store";
import { phonemeLabel } from "@/lib/analysis";
import { PHRASES } from "@/lib/phrases";
import type { TwinLang } from "@/lib/types";

const LANGS: TwinLang[] = ["en", "es", "tr", "ru"];

export default function TwinPage() {
  const router = useRouter();
  const t = useT();
  const mode = useFlow((s) => s.mode);
  const recording = useFlow((s) => s.recording);
  const assess = useFlow((s) => s.assess.data);
  const twin = useFlow((s) => s.twin);
  const video = useFlow((s) => s.video);
  const langs = useFlow((s) => s.langs);
  const phraseId = useFlow((s) => s.phraseId);
  const findings = useFlow((s) => s.findings);
  const hasType = useFlow((s) => Boolean(s.speakingType));
  const [side, setSide] = useState<"orig" | "twin">("twin");
  const [lang, setLang] = useState<TwinLang>("en");
  const [playing, setPlaying] = useState(false);
  const left = useRef<VideoStageHandle>(null);
  const right = useRef<VideoStageHandle>(null);
  const lipsyncRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!recording || twin.status !== "done") router.replace(recording ? "/analysis" : "/");
  }, [recording, twin.status, router]);
  useEffect(() => () => stopAudio(), []);

  const langState = lang === "en" ? undefined : langs[lang];

  if (!recording || !twin.data) return null;
  const videoReady = video.status === "ready" && video.url && lang === "en";
  const speechStart = Math.max(0, (assess?.words[0]?.start ?? 0.3) - 0.2);

  function stopAll() {
    stopAudio();
    [left.current?.video, right.current?.video, lipsyncRef.current].forEach((v) => v?.pause());
    setPlaying(false);
  }

  async function playOrig() {
    stopAll();
    setSide("orig");
    const v = left.current?.video;
    if (!v) return;
    v.currentTime = 0;
    v.muted = false;
    await v.play().catch(() => undefined);
    setPlaying(true);
  }

  async function playTwin(l: TwinLang = lang) {
    stopAll();
    setSide("twin");
    noteTwinPlay();
    if (l === "en" && video.status === "ready" && lipsyncRef.current) {
      lipsyncRef.current.currentTime = 0;
      await lipsyncRef.current.play().catch(() => undefined);
      setPlaying(true);
      return;
    }
    const v = right.current?.video;
    if (v) {
      v.muted = true;
      v.currentTime = speechStart;
      void v.play().catch(() => undefined);
    }
    // Состояние языка берём из стора: после requestLang оно свежее, чем замыкание рендера.
    const ls = l === "en" ? undefined : flow.get().langs[l];
    const url = l === "en" ? twin.data!.audioUrl : ls?.data?.url;
    const text = l === "en" ? PHRASES[phraseId].text : (ls?.data?.text ?? PHRASES[phraseId].translations[l]);
    setPlaying(true);
    const a = await playClip(url, text, l);
    const done = () => {
      v?.pause();
      setPlaying(false);
    };
    if (a) a.onended = done;
    else setTimeout(done, 5000);
  }

  const toggle = () => (playing ? stopAll() : side === "orig" ? playOrig() : playTwin());

  const chooseLang = (l: TwinLang) => {
    stopAll();
    setLang(l);
    setSide("twin");
    noteLang(l);
    if (l === "en") return;
    void requestLang(l).then(() => {
      if (flow.get().langs[l]?.status === "done") void playTwin(l);
    });
  };

  const main = findings[0];
  const langMock = langState?.data?.mock;

  return (
    <Screen
      back="/analysis"
      title={t.twin.title}
      subtitle={t.twin.subtitle}
      badge={mode === "demo" ? <DemoBadge /> : twin.mock ? <MockBadge>{t.twin.mock}</MockBadge> : undefined}
    >
      <div className="media-frame">
        <div className="relative grid grid-cols-2 gap-1.5">
          <div className={`transition-opacity ${side === "orig" ? "" : "opacity-60"}`}>
            <VideoStage ref={left} src={recording.url} poster={recording.poster} frames={recording.frames} mirror={mode !== "demo"} className="aspect-[3/4] !rounded-l-[22px] !rounded-r-md" onEnded={() => setPlaying(false)} />
          </div>
          <div className={`transition-opacity ${side === "twin" ? "" : "opacity-60"}`}>
            {videoReady ? (
              <div className="relative aspect-[3/4] overflow-hidden rounded-l-md rounded-r-[22px] bg-butter">
                <video ref={lipsyncRef} src={video.url} playsInline preload="auto" onEnded={() => setPlaying(false)} className={`absolute inset-0 size-full object-cover ${mode !== "demo" ? "-scale-x-100" : ""}`} />
              </div>
            ) : (
              <VideoStage ref={right} src={recording.url} poster={recording.poster} frames={[]} muted mirror={mode !== "demo"} className="aspect-[3/4] !rounded-l-md !rounded-r-[22px] !bg-butter" />
            )}
          </div>
          <PlayButton playing={playing} onClick={toggle} className="absolute left-1/2 top-[calc(100%-36px)] -translate-x-1/2" />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-full bg-cream-2 p-1.5">
          <button onClick={playOrig} className={`h-12 rounded-full text-[19px] font-extrabold ${side === "orig" ? "btn-primary" : ""}`}>{t.common.original}</button>
          <button onClick={() => playTwin()} className={`h-12 rounded-full text-[19px] font-extrabold ${side === "twin" ? "btn-primary" : ""}`}>{t.common.twin}</button>
        </div>
      </div>

      <div className="card flex items-center justify-center gap-3 rounded-full px-5 py-3.5 text-[18px] font-extrabold">
        {video.status === "ready" ? (
          <><Icon name="check" className="size-6 text-good" /> {t.twin.videoReady}</>
        ) : video.status === "pending" || video.status === "uploading" ? (
          <><Spinner className="size-6 text-orange" /> {t.twin.videoPending}</>
        ) : (
          <><Icon name="headphones" className="size-6 text-orange" /> {t.twin.audioOnly}</>
        )}
      </div>
      {twin.data.score !== undefined && (
        <p className="-mt-2 text-center text-[14px] font-bold text-white">
          {t.twin.check(twin.data.score)}
          {twin.data.similarity !== undefined && t.twin.similarity(twin.data.similarity)}
        </p>
      )}

      <div>
        <p className="title-shadow mb-2 text-center text-[19px] font-extrabold text-white">{t.twin.langTitle}</p>
        <div className="card grid grid-cols-4 gap-1.5 rounded-full p-1.5">
          {LANGS.map((l) => (
            <button key={l} onClick={() => chooseLang(l)} className={`flex h-12 items-center justify-center rounded-full text-[19px] font-extrabold ${lang === l ? "btn-primary" : "bg-cream-2"}`}>
              {langs[l]?.status === "pending" ? <Spinner /> : l.toUpperCase()}
            </button>
          ))}
        </div>
        {lang !== "en" && langState?.data && (
          <p className="mt-2 text-center text-[15px] font-bold text-white">
            «{langState.data.text}» {langMock && <MockBadge>{t.twin.systemVoice}</MockBadge>}
          </p>
        )}
      </div>

      <div className="mt-1 flex flex-col gap-4">
        <div>
          <Btn onClick={() => router.push("/coach")}>{main ? t.twin.practice(phonemeLabel(main.phoneme)) : t.analysis.practice}</Btn>
          {hasType && <p className="mt-2 text-center text-[14px] font-bold text-white">{t.twin.typeHint}</p>}
        </div>
        <Btn variant="soft" size="md" onClick={() => router.push("/share")} icon={<Icon name="upload" className="size-6" />}>
          {t.common.share}
        </Btn>
      </div>
    </Screen>
  );
}
