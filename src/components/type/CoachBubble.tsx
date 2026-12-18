"use client";

import { setToneOverride } from "@/lib/client/speakingType";
import { useFlow, type CoachAttempt } from "@/lib/client/store";
import { coachLine, coachTip, SPEAKING_TYPE_ON, type CoachState } from "@/lib/speakingTypes";
import { FamilyCat } from "./TypeCard";

// Кот в коуче говорит в тоне Speaking Type: строгий (H) или добрый (S). Тон можно переключить.

export function CoachBubble({ word, sound, attempts }: { word: string; sound: string; attempts: CoachAttempt[] }) {
  const type = useFlow((s) => s.speakingType);
  const override = useFlow((s) => s.typeSignals.toneOverride);
  if (!SPEAKING_TYPE_ON || !type) return null;

  const tone = override ?? (type.axes[3].letter === "H" ? "H" : "S");
  const first = attempts[0];
  const last = attempts[attempts.length - 1];
  const state: CoachState = !last ? "before" : last.close >= 80 ? "good" : last.close < 60 ? "fail" : "mid";
  const letters = { tempo: type.axes[0].letter, mouth: type.axes[1].letter, start: type.axes[2].letter };

  return (
    <div className="card flex gap-3 px-4 py-3" data-testid="coach-bubble">
      <FamilyCat code={type.code} className="size-14 rounded-full" />
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-black leading-snug">
          {coachLine(tone, state, { word, sound, close: last?.close ?? 0, delta: last && first ? last.close - first.close : 0 })}
        </p>
        <p className="mt-1 text-[14px] font-bold leading-snug text-ink-soft">{coachTip(letters, state)}</p>
        <div role="group" aria-label="Тон кота" className="mt-2 inline-grid grid-cols-2 gap-1 rounded-full bg-cream-2 p-1 text-[14px] font-extrabold">
          {(["H", "S"] as const).map((t) => (
            <button key={t} onClick={() => setToneOverride(t)} aria-pressed={tone === t} className={`min-h-9 rounded-full px-4 ${tone === t ? "btn-primary" : ""}`}>
              {t === "H" ? "Строже" : "Мягче"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
