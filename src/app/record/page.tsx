"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import { LevelMeter, LiveCamera } from "@/components/LiveCamera";
import { Btn, Card, Icon, Pill, PhraseCard, Screen, Spinner, DemoBadge } from "@/components/ui";
import { fmtTime, VideoStage, type VideoStageHandle } from "@/components/VideoStage";
import { currentStream, pickVideoMime, type Detection } from "@/lib/client/camera";
import { useT } from "@/lib/client/lang";
import { startProcessing } from "@/lib/client/pipeline";
import { flow, initialSignals, useFlow } from "@/lib/client/store";
import { estimateAvOffset } from "@/lib/avsync";
import { toWavs } from "@/lib/wav";
import type { LipFrame } from "@/lib/types";

const TARGET_S = 15;
const MIN_S = 3;
type Phase = "countdown" | "recording" | "saving" | "review";

export default function RecordPage() {
  const router = useRouter();
  const t = useT();
  const mode = useFlow((s) => s.mode);
  const phraseId = useFlow((s) => s.phraseId);
  const recording = useFlow((s) => s.recording);
  const [stream] = useState<MediaStream | null>(() => (typeof window === "undefined" ? null : currentStream()));
  const [phase, setPhase] = useState<Phase>(recording ? "review" : "countdown");
  const [take, setTake] = useState(0);

  useEffect(() => {
    if (flow.get().mode !== "demo" && (!currentStream() || !flow.get().consent)) router.replace("/start");
  }, [router]);

  if (mode === "demo") return <Review demo />;
  if (!stream) return <Screen back="/start" title={t.record.readAloud}><div className="grid flex-1 place-items-center text-white"><Spinner className="size-10" /></div></Screen>;
  if (phase === "review" && recording)
    return (
      <Review
        onRetake={() => {
          // Перезаписи — сигнал оси «Старт» Speaking Type.
          flow.resetResults({ typeSignals: { ...initialSignals(), retakes: flow.get().typeSignals.retakes + 1 } });
          setTake((n) => n + 1);
          setPhase("countdown");
        }}
      />
    );
  return <Capture key={`${phraseId}-${take}`} stream={stream} phase={phase} setPhase={setPhase} />;
}

function Capture({ stream, phase, setPhase }: { stream: MediaStream; phase: Phase; setPhase: (p: Phase) => void }) {
  const router = useRouter();
  const t = useT();
  const phraseId = useFlow((s) => s.phraseId);
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const t0 = useRef(0);
  const frames = useRef<LipFrame[]>([]);
  const chunks = useRef<Blob[]>([]);

  // Отсчёт 3-2-1: сетка губ уже видна — первый вау до начала записи.
  useEffect(() => {
    if (phase !== "countdown") return;
    const id = setInterval(() => {
      setCount((c) => {
        if (c <= 1) {
          clearInterval(id);
          begin();
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    if (phase !== "recording") return;
    const id = setInterval(() => {
      const e = (performance.now() - t0.current) / 1000;
      setElapsed(e);
      if (e >= TARGET_S) stop();
    }, 200);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  function begin() {
    const mime = pickVideoMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 1_500_000 } : undefined);
    chunks.current = [];
    frames.current = [];
    rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    rec.onstart = () => {
      t0.current = performance.now();
      setPhase("recording");
    };
    rec.onstop = () => void finish(rec.mimeType || mime || "video/webm");
    recRef.current = rec;
    rec.start(250);
  }

  function stop() {
    if (recRef.current?.state === "recording") {
      setPhase("saving");
      recRef.current.stop();
    }
  }

  async function finish(mime: string) {
    const duration = (performance.now() - t0.current) / 1000;
    const blob = new Blob(chunks.current, { type: mime });
    const url = URL.createObjectURL(blob);
    try {
      const { wav16, wav24, level: lvl, samples16 } = await toWavs(blob);
      const faceRatio = frames.current.length / Math.max(1, duration * 20);
      // Время кадров идёт от onstart, звук — от начала файла: сверяем по раскрытию рта и громкости.
      const sync = estimateAvOffset(frames.current, samples16, 16000);
      flow.set({
        recording: { url, blob, mime, duration, frames: frames.current, poster: undefined, avOffset: sync?.offset },
        wav16,
        wav24,
        quality: { quiet: lvl < 0.01, noFace: faceRatio < 0.3 },
        typeSignals: { ...flow.get().typeSignals, level: lvl },
      });
      // Подходящую запись начинаем обрабатывать сразу, пока человек смотрит превью.
      if (lvl >= 0.01) startProcessing();
    } catch {
      flow.set({ recording: { url, blob, mime, duration, frames: frames.current } });
    }
    setPhase("review");
  }

  function onFrame(d: Detection | null, now: number) {
    // now — момент снятия кадра; ответ трекера приходит позже, поэтому кадр до старта записи отбрасываем.
    if (!d || recRef.current?.state !== "recording" || now < t0.current) return;
    frames.current.push({ t: (now - t0.current) / 1000, bs: d.bs, lips: d.lips, ...(d.mouth && { mouth: d.mouth }) });
  }

  const title = phase === "countdown" ? t.record.getReady : t.record.readAloud;
  return (
    <Screen back={() => { recRef.current?.stop(); router.push("/start"); }} title={title}>
      <PhraseCard phraseId={phraseId} />
      <div className="media-frame">
        <LiveCamera stream={stream} onFrame={onFrame} onLevel={setLevel} className="aspect-[4/4.6]">
          {phase === "countdown" && count > 0 && (
            <span key={count} className="pop absolute bottom-6 left-1/2 grid size-28 -translate-x-1/2 place-items-center rounded-full bg-cream text-[64px] font-black text-orange shadow-lg">
              {count}
            </span>
          )}
          {phase !== "countdown" && (
            <>
              <Pill className="absolute left-3 top-3 !text-[16px]">
                <span className="size-3 animate-pulse rounded-full bg-[#ff3b30]" />
                {fmtTime(elapsed)} / {fmtTime(TARGET_S)}
              </Pill>
              <div className="absolute inset-x-6 bottom-4">
                <LevelMeter level={level} />
              </div>
            </>
          )}
        </LiveCamera>
      </div>
      <div className="mt-auto">
        {phase === "countdown" ? (
          <Btn variant="soft" onClick={() => router.push("/start")}>{t.record.cancel}</Btn>
        ) : (
          <Btn onClick={stop} disabled={phase === "saving" || elapsed < MIN_S} icon={phase === "saving" ? <Spinner className="size-7" /> : <Icon name="stop" className="size-8" />}>
            {phase === "saving" ? t.record.saving : t.record.stop}
          </Btn>
        )}
      </div>
    </Screen>
  );
}

function Review({ demo, onRetake }: { demo?: boolean; onRetake?: () => void }) {
  const router = useRouter();
  const tr = useT();
  const phraseId = useFlow((s) => s.phraseId);
  const recording = useFlow((s) => s.recording);
  const quality = useFlow((s) => s.quality);
  const assessDone = useFlow((s) => s.assess.status === "done");
  const stage = useRef<VideoStageHandle>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  // Первая сцена экрана обработки — заранее, чтобы кот не появлялся с задержкой.
  preload("/img/processing/listen.webp", { as: "image" });

  if (!recording) {
    return (
      <Screen back="/" title={tr.record.ready}>
        <div className="grid flex-1 place-items-center text-white">
          <Spinner className="size-10" />
        </div>
      </Screen>
    );
  }

  const toggle = () => {
    const v = stage.current?.video;
    if (!v) return;
    if (v.paused) void v.play().then(() => setPlaying(true));
    else {
      v.pause();
      setPlaying(false);
    }
  };
  const next = () => {
    if (quality?.quiet) return;
    if (flow.get().assess.status === "idle") startProcessing();
    // Пример тоже проходит экран обработки: там короткий повтор этапов на сохранённых ответах.
    router.push(assessDone && !demo ? "/analysis" : "/processing");
  };

  return (
    <Screen back={demo ? "/" : "/start"} title={tr.record.ready} badge={demo ? <DemoBadge /> : undefined}>
      <PhraseCard phraseId={phraseId} />
      <div className="media-frame">
        <VideoStage ref={stage} src={recording.url} poster={recording.poster} frames={recording.frames} mirror={!demo} className="aspect-[4/4.2]" onTime={setT} onEnded={() => setPlaying(false)}>
          <div className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-full bg-cream px-4 py-2.5 shadow">
            <button onClick={toggle} aria-label={playing ? tr.common.pause : tr.common.play} className="text-orange">
              <Icon name={playing ? "pause" : "play"} className="size-8" />
            </button>
            <div className="relative h-2 flex-1 rounded-full bg-line">
              <span className="absolute inset-y-0 left-0 rounded-full bg-orange" style={{ width: `${Math.min(100, (t / recording.duration) * 100)}%` }} />
            </div>
            <span className="text-[15px] font-extrabold tabular-nums">
              {fmtTime(t)} / {fmtTime(recording.duration)}
            </span>
          </div>
        </VideoStage>
      </div>
      {!demo && quality?.quiet && <Card className="bg-butter px-5 py-3 text-[15px] font-bold">{tr.record.quiet}</Card>}
      {!demo && !quality?.quiet && quality?.noFace && <Card className="bg-butter px-5 py-3 text-[15px] font-bold">{tr.record.noFace}</Card>}
      <div className="mt-auto flex flex-col gap-4">
        <Btn onClick={next} disabled={!demo && quality?.quiet}>{tr.record.toAnalysis}</Btn>
        {demo ? (
          <Btn variant="soft" onClick={() => router.push("/start")} icon={<Icon name="mic" className="size-7 text-orange" />}>
            {tr.common.recordMe}
          </Btn>
        ) : (
          <Btn variant="soft" onClick={onRetake} icon={<Icon name="redo" className="size-7 text-orange" />}>
            {tr.common.retake}
          </Btn>
        )}
      </div>
    </Screen>
  );
}
