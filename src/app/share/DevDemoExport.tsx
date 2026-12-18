"use client";

import { useState } from "react";
import { flow } from "@/lib/client/store";
import type { DemoManifest } from "@/lib/client/demo";

// Только в dev: сохраняет текущий живой прогон как набор для «Посмотреть на примере» (public/demo/).
export function DevDemoExport() {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");

  const run = async () => {
    const s = flow.get();
    if (!s.recording?.blob || !s.assess.data || !s.twin.data) return;
    setState("busy");
    const files: [string, Blob][] = [];
    const ext = s.recording.mime.includes("mp4") ? "mp4" : "webm";
    files.push([`original.${ext}`, s.recording.blob]);
    const grab = async (url: string | undefined, name: string) => {
      if (!url) return false;
      try {
        files.push([name, await (await fetch(url)).blob()]);
        return true;
      } catch {
        return false;
      }
    };
    await grab(s.twin.data.audioUrl, "twin.wav");
    const hasVideo = s.video.status === "ready" && (await grab(s.video.url, "twin-video.mp4"));
    for (const [k, v] of Object.entries(s.wordAudio)) await grab(v.data?.url, `word-${k.replace(/[^a-z]/g, "")}.wav`);
    const langs: string[] = [];
    for (const [k, v] of Object.entries(s.langs)) if (await grab(v.data?.url, `twin-${k}.wav`)) langs.push(k);

    const manifest: DemoManifest = {
      phraseId: s.phraseId,
      video: `original.${ext}`,
      mime: s.recording.mime,
      duration: s.recording.duration,
      frames: s.recording.frames,
      assessment: s.assess.data,
      accentDna: s.dna.data,
      twin: { audio: "twin.wav", words: s.twin.data.words, score: s.twin.data.score },
      twinVideo: hasVideo ? "twin-video.mp4" : undefined,
      coach: s.coach.length ? s.coach : undefined,
      langs,
      capturedAt: new Date().toISOString(),
    };
    files.push(["manifest.json", new Blob([JSON.stringify(manifest)], { type: "application/json" })]);
    for (const [name, blob] of files) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      await new Promise((r) => setTimeout(r, 300));
    }
    setState("done");
  };

  return (
    <button onClick={run} className="rounded-2xl border-2 border-dashed border-white/70 px-4 py-3 text-[14px] font-bold text-white">
      {state === "busy" ? "Сохраняем…" : state === "done" ? "Файлы скачаны — положи их в public/demo/" : "DEV: сохранить этот прогон как демо-набор"}
    </button>
  );
}
