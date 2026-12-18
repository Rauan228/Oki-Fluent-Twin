import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeSpeakingType } from "@/lib/speakingType";
import { isTypeCode, typeInfo } from "@/lib/speakingTypes";
import type { Assessment, LipFrame } from "@/lib/types";

const demo = JSON.parse(readFileSync("public/demo/manifest.json", "utf8")) as { assessment: Assessment; frames: LipFrame[] };
const base = { retakes: 0, quiz: {}, coach: [], twinPlays: 0, langsTried: 0, reveal4: false };

describe("Speaking Type", () => {
  it("до тренировки — три буквы, после — полный код из списка типов", () => {
    const partial = computeSpeakingType({ ...base, assessment: demo.assessment, frames: demo.frames });
    expect(partial.partial).toBe(true);
    expect(partial.code).toHaveLength(3);
    const full = computeSpeakingType({ ...base, assessment: demo.assessment, frames: demo.frames, reveal4: true, coach: [{ close: 60 }] });
    expect(full.code).toHaveLength(4);
    expect(isTypeCode(full.code) && typeInfo(full.code, "ru")).toBeTruthy();
  });

  it("детерминирован и слушается переключателя тона", () => {
    const input = { ...base, assessment: demo.assessment, frames: demo.frames, reveal4: true };
    expect(computeSpeakingType(input).code).toBe(computeSpeakingType(input).code);
    expect(computeSpeakingType({ ...input, toneOverride: "H" }).code.at(-1)).toBe("H");
    expect(computeSpeakingType({ ...input, toneOverride: "S" }).code.at(-1)).toBe("S");
  });

  it("без записи тип строится по ответам опроса", () => {
    const t = computeSpeakingType({ ...base, quiz: { tempo: 1, mouth: 1, start: 1, tone: 1 }, reveal4: true, noFace: true });
    expect(t.code).toHaveLength(4);
  });
});
