import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { AccentDna } from "../types";
import { ACCENT_SCHEMA, accentSystem, normalizeDna, type AccentInput } from "./accent";

// Accent DNA через Claude — если задан ANTHROPIC_API_KEY.
export async function claudeAccentDna(input: AccentInput): Promise<AccentDna> {
  const client = new Anthropic();
  const response = await client.beta.messages.create(
    {
      model: "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: accentSystem(input.lang),
      output_config: { effort: "low", format: { type: "json_schema", schema: ACCENT_SCHEMA } },
      messages: [{ role: "user", content: JSON.stringify({ errors: input.errors, overall: input.overall }) }],
    },
    { timeout: 20_000 },
  );
  if (response.stop_reason === "refusal") throw new Error("Claude refused accent card");
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("Claude: empty response");
  const parsed = JSON.parse(text.text) as AccentDna;
  return normalizeDna(parsed);
}
