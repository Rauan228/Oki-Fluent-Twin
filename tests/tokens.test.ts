import { describe, expect, it } from "vitest";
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
