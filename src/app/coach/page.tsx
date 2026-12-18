"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LiveCamera } from "@/components/LiveCamera";
import { CoachBubble } from "@/components/type/CoachBubble";
import { Btn, Card, Icon, MockBadge, Screen, Spinner, DemoBadge } from "@/components/ui";
import { VideoStage } from "@/components/VideoStage";
import { closeness, phonemeLabel } from "@/lib/analysis";
import { playClip } from "@/lib/client/audio";
import { currentStream, pickAudioMime, type Detection } from "@/lib/client/camera";
import { useT } from "@/lib/client/lang";
import { assessAttempt, requestWord } from "@/lib/client/pipeline";
import { noteCoachListen, recomputeType } from "@/lib/client/speakingType";
import { flow, useFlow, type CoachAttempt } from "@/lib/client/store";
import { framesIn, scoreViseme } from "@/lib/visemes";
import { decodeToMono, encodeWav } from "@/lib/wav";
import type { LipFrame } from "@/lib/types";

const ATTEMPT_S = 2.5;

export default function CoachPage() {
  const router = useRouter();
  const t = useT();
  const mode = useFlow((s) => s.mode);
  const recording = useFlow((s) => s.recording);
  const findings = useFlow((s) => s.findings);
  const twin = useFlow((s) => s.twin.data);
  const video = useFlow((s) => s.video);
  const attempts = useFlow((s) => s.coach);
  const demoCoach = useFlow((s) => s.demoCoach);
  const words = useFlow((s) => s.assess.data?.words);
  const wordAudio = useFlow((s) => s.wordAudio);
  // Тип «Разгон» (C): до первой попытки подсвечиваем «Послушать» — сначала эталон, потом своя попытка.
  const listenFirst = useFlow((s) => s.speakingType?.axes[2]?.letter === "C" && s.typeSignals.coachListens === 0 && s.coach.length === 0);
  const [stream] = useState<MediaStream | null>(() => (typeof window === "undefined" ? null : currentStream()));
  const [phase, setPhase] = useState<"idle" | "recording" | "scoring">("idle");
  const [error, setError] = useState(false);
  const frames = useRef<LipFrame[]>([]);
  const t0 = useRef(0);
  const recording_ = useRef(false);

  const main = findings[0];
  const word = (main?.word ?? "Wow").replace(/[^A-Za-z']/g, "");
  const wordKey = word.toLowerCase();

  useEffect(() => {
    if (!recording || !main) {
      router.replace("/");
      return;
    }
    void requestWord(word);
  }, [recording, main, mode, word, router]);

  if (!recording || !main) return null;
  const last = attempts[attempts.length - 1];

  // Сегмент слова: в видео-двойнике — по таймингам аудио двойника, иначе в исходной записи.
  const twinWord = twin?.words?.find((w) => w.text.replace(/[^A-Za-z']/g, "").toLowerCase() === wordKey);
  const origWord = words?.[main.wordIndex];
  const useLipsync = video.status === "ready" && video.url && twinWord;
  const rightSrc = useLipsync ? video.url! : recording.url;
  const rightRange: [number, number] | undefined = useLipsync
    ? [Math.max(0, twinWord!.start - 0.15), twinWord!.end + 0.2]
    : origWord && [Math.max(0, origWord.start - 0.15), origWord.end + 0.2];

  const listen = () => {
    noteCoachListen();
    const w = wordAudio[wordKey]?.data;
    void playClip(w?.url, word, "en");
  };

  function onFrame(d: Detection | null, now: number) {
    if (!d || !recording_.current || now < t0.current) return;
    frames.current.push({ t: (now - t0.current) / 1000, bs: d.bs, lips: d.lips, ...(d.mouth && { mouth: d.mouth }) });
  }

  async function recordAttempt() {
    if (!stream) return;
    setError(false);
    const audioStream = new MediaStream(stream.getAudioTracks());
    const mime = pickAudioMime();
    const rec = new MediaRecorder(audioStream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    frames.current = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstart = () => {
      t0.current = performance.now();
      recording_.current = true;
      setPhase("recording");
    };
    rec.onstop = async () => {
      recording_.current = false;
      setPhase("scoring");
      try {
        const blob = new Blob(chunks, { type: rec.mimeType || mime });
        const wav = encodeWav(await decodeToMono(blob, 16000), 16000);
        const a = await assessAttempt(wav, word, attempts.length + 1);
        const ph = a.words[0]?.phonemes.find((p) => p.ipa === main.phoneme) ?? a.words[0]?.phonemes[0];
        const sound = Math.round(ph?.score ?? a.words[0]?.score ?? 0);
        const lip = ph ? scoreViseme(main.phoneme, framesIn(frames.current, ph.start, ph.end), frames.current) : null;
        const attempt: CoachAttempt = { sound, lips: lip?.score, close: closeness(sound, lip?.score) };
        flow.set((s) => ({ coach: [...s.coach, attempt] }));
        recomputeType();
      } catch {
        setError(true);
      }
      setPhase("idle");
    };
    rec.start();
    setTimeout(() => rec.state === "recording" && rec.stop(), ATTEMPT_S * 1000);
  }

  function nextDemo() {
    const list = demoCoach ?? [];
    const next = list[attempts.length % Math.max(1, list.length)];
    if (next) flow.set((s) => ({ coach: [...s.coach, next] }));
    recomputeType();
  }

  const assessMock = flow.get().integrations && !flow.get().integrations?.assess;

  return (
    <Screen back="/twin" title={t.coach.title(phonemeLabel(main.phoneme))} badge={mode === "demo" ? <DemoBadge /> : assessMock ? <MockBadge>{t.coach.mock}</MockBadge> : undefined}>
      <div className="card mx-auto -mt-1 flex items-center gap-4 rounded-full py-2.5 pl-8 pr-5">
        <span lang="en" className="text-[40px] font-black leading-none">{word}</span>
        <span className="h-9 w-[2px] bg-line" />
        <button onClick={listen} className={`flex items-center gap-2 rounded-full text-[18px] font-extrabold ${listenFirst ? "-my-1 -mr-2 animate-pulse bg-butter py-1 pl-2 pr-3 ring-4 ring-orange/50" : ""}`}>
          {wordAudio[wordKey]?.status === "pending" ? <Spinner className="size-7 text-orange" /> : <Icon name="speaker" className="size-8 text-orange" />}
          {t.coach.listen}
        </button>
      </div>

      <div className="media-frame grid grid-cols-2 gap-1.5">
        <figure>
          {mode === "live" && stream ? (
            <LiveCamera stream={stream} onFrame={onFrame} ghost={main.phoneme} className="aspect-[3/4] !rounded-l-[22px] !rounded-r-md">
              {phase === "recording" && <span className="absolute left-2 top-2 size-4 animate-pulse rounded-full bg-[#ff3b30]" />}
            </LiveCamera>
          ) : (
            <AutoLoop src={recording.url} frames={recording.frames} range={origWord ? [Math.max(0, origWord.start - 0.15), origWord.end + 0.2] : undefined} mirror={false} className="aspect-[3/4] !rounded-l-[22px] !rounded-r-md" />
          )}
          <figcaption className="py-2 text-center text-[19px] font-extrabold">{mode === "live" ? t.common.you : t.coach.example}</figcaption>
        </figure>
        <figure>
          <AutoLoop src={rightSrc} range={rightRange} mirror={mode !== "demo"} className="aspect-[3/4] !rounded-l-md !rounded-r-[22px] !bg-butter" />
          <figcaption className="py-2 text-center text-[19px] font-extrabold">{useLipsync ? t.coach.twinSlow : t.coach.recSlow}</figcaption>
        </figure>
      </div>

      <CoachBubble word={word} sound={phonemeLabel(main.phoneme)} attempts={attempts} />

      <Card className="px-6 py-4">
        <div className="flex items-center gap-4">
          <span className="text-[52px] font-black leading-none tabular-nums">{last ? `${last.close}%` : "—"}</span>
          <span className="h-10 w-[2px] bg-line" />
          <span className="text-[19px] font-extrabold">{t.coach.closeness}</span>
        </div>
        <div className="mt-3 h-3.5 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-orange transition-[width] duration-700" style={{ width: `${last?.close ?? 0}%` }} />
        </div>
        <div className="mt-3 grid grid-cols-2 border-t-2 border-line pt-3 text-center">
          <p className="text-[17px] font-bold">{t.coach.sound} <b className="ml-2 text-[30px] font-black">{last?.sound ?? "—"}</b></p>
          <p className="border-l-2 border-line text-[17px] font-bold">{t.coach.lips} <b className="ml-2 text-[30px] font-black">{last ? (last.lips ?? t.coach.na) : "—"}</b></p>
        </div>
        {attempts.length > 1 && (
          <p className="mt-2 text-center text-[14px] font-bold text-ink-soft">{t.coach.attempts}{attempts.map((a) => `${a.close}%`).join(" → ")}</p>
        )}
      </Card>
      {error && <Card className="bg-butter px-5 py-3 text-[15px] font-bold">{t.coach.notHeard}</Card>}
      {mode === "live" && !stream && <Card className="bg-butter px-5 py-3 text-[15px] font-bold">{t.coach.cameraOff}</Card>}

      <div className="flex flex-col gap-3">
        {mode === "demo" ? (
          <Btn onClick={nextDemo} icon={<Icon name="play" className="size-8" />}>{t.coach.nextDemo}</Btn>
        ) : (
          <Btn onClick={recordAttempt} disabled={!stream || phase !== "idle"} icon={phase === "idle" ? <Icon name="mic" className="size-7" /> : <Spinner className="size-7" />}>
            {phase === "recording" ? t.coach.speak : phase === "scoring" ? t.coach.scoring : attempts.length ? t.coach.again : t.coach.recordAttempt}
          </Btn>
        )}
        {attempts.length > 0 && (
          <Btn variant="soft" size="md" className="mx-auto !w-[86%]" onClick={() => router.push("/share")}>{t.coach.finish}</Btn>
        )}
      </div>
    </Screen>
  );
}

/** Беззвучный цикл одного слова в 0.5× (C-3). */
function AutoLoop({ src, range, mirror, className, frames = [] }: { src: string; range?: [number, number]; mirror: boolean; className: string; frames?: LipFrame[] }) {
  const ref = useRef<{ video: HTMLVideoElement | null }>(null);
  const [from, to] = range ?? [0, 0];
  useEffect(() => {
    const v = ref.current?.video;
    if (!v) return;
    v.muted = true;
    v.currentTime = from;
    void v.play().catch(() => undefined);
  }, [src, from, to]);
  return <VideoStage ref={ref} src={src} frames={frames} muted forceSlow loopRange={range} mirror={mirror} className={className} />;
}
