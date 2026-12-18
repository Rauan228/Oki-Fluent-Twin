import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildFindings } from "@/lib/analysis";
import type { Assessment, LipFrame } from "@/lib/types";

// Регрессия демо без камеры: кот с акцентом кусает губу на /w/ — разбор должен это показать.
describe("демо-набор", () => {
  it("первая находка — /w/, губа коснулась зубов", () => {
    const m = JSON.parse(readFileSync("public/demo/manifest.json", "utf8")) as { assessment: Assessment; frames: LipFrame[] };
    const [first] = buildFindings(m.assessment, m.frames);
    expect(first.phoneme).toBe("w");
    expect(first.lipVerdict).toBe("lip-teeth");
  });
});
