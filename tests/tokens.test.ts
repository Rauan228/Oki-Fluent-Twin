import { describe, expect, it } from "vitest";
import { getChallenge, saveChallenge } from "@/lib/server/challenges";
import { sign, verify, verifyVoiceRef } from "@/lib/server/token";

describe("подписанные токены", () => {
  it("читает своё и отклоняет подделку", () => {
    const t = sign({ a: 1 });
    expect(verify<{ a: number }>(t)?.a).toBe(1);
    const [body, mac] = t.split(".");
    expect(verify(`${body}x.${mac}`)).toBeNull();
    expect(verify(`${body}.${mac.slice(0, -1)}A`)).toBeNull();
    expect(verifyVoiceRef("garbage")).toBeNull();
  });
});

describe("ссылка-вызов без KV", () => {
  it("переживает упаковку в ссылку и не открывается после правки", async () => {
    const id = await saveChallenge({ id: "x", name: "Аружан", score: 82, phraseId: "th", hardPhoneme: "θ", createdAt: Date.now() });
    const c = await getChallenge(id);
    expect(c).toMatchObject({ name: "Аружан", score: 82, phraseId: "th", hardPhoneme: "θ" });
    expect(await getChallenge(id.slice(0, -2) + "AA")).toBeNull();
  });
});
