import "server-only";
import type { Assessment, WordResult } from "../types";
import { env } from "./env";

// Azure AI Speech — Pronunciation Assessment через REST для коротких аудио (≤ 30 с), WAV 16 кГц mono.

interface AzurePhoneme {
  Phoneme: string;
  Offset: number;
  Duration: number;
  PronunciationAssessment?: { AccuracyScore: number; NBestPhonemes?: { Phoneme: string; Score: number }[] };
}
interface AzureWord {
  Word: string;
  Offset: number;
  Duration: number;
  PronunciationAssessment?: { AccuracyScore: number; ErrorType?: string };
  Phonemes?: AzurePhoneme[];
}
interface AzureResponse {
  RecognitionStatus: string;
  NBest?: {
    AccuracyScore?: number;
    FluencyScore?: number;
    CompletenessScore?: number;
    PronScore?: number;
    PronunciationAssessment?: { AccuracyScore: number; FluencyScore: number; CompletenessScore: number; PronScore: number };
    Words?: AzureWord[];
  }[];
}

const TICK = 1e7;

export class AzureError extends Error {}

export async function assessPronunciation(wav16: Buffer, referenceText: string): Promise<Assessment> {
  const config = {
    ReferenceText: referenceText,
    GradingSystem: "HundredMark",
    Granularity: "Phoneme",
    Dimension: "Comprehensive",
    EnableMiscue: true,
    PhonemeAlphabet: "IPA",
    NBestPhonemeCount: 3,
  };
  const url = `https://${env.azureRegion}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": env.azureKey!,
      "Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000",
      Accept: "application/json",
      "Pronunciation-Assessment": Buffer.from(JSON.stringify(config)).toString("base64"),
    },
    body: new Uint8Array(wav16),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new AzureError(`Azure ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as AzureResponse;
  const best = data.NBest?.[0];
  if (data.RecognitionStatus !== "Success" || !best) throw new AzureError(`Azure: ${data.RecognitionStatus}`);

  const pa = best.PronunciationAssessment;
  const words: WordResult[] = (best.Words ?? [])
    .filter((w) => w.PronunciationAssessment?.ErrorType !== "Insertion")
    .map((w) => ({
      text: w.Word,
      score: w.PronunciationAssessment?.AccuracyScore ?? 0,
      start: w.Offset / TICK,
      end: (w.Offset + w.Duration) / TICK,
      errorType: w.PronunciationAssessment?.ErrorType,
      phonemes: (w.Phonemes ?? []).map((p) => {
        const nbest = p.PronunciationAssessment?.NBestPhonemes;
        const top = nbest?.[0]?.Phoneme;
        return {
          ipa: p.Phoneme,
          score: p.PronunciationAssessment?.AccuracyScore ?? 0,
          start: p.Offset / TICK,
          end: (p.Offset + p.Duration) / TICK,
          heard: top && top !== p.Phoneme ? top : undefined,
        };
      }),
    }));

  return {
    words: restoreDisplayText(words, referenceText),
    overall: {
      pron: Math.round(pa?.PronScore ?? best.PronScore ?? 0),
      accuracy: Math.round(pa?.AccuracyScore ?? best.AccuracyScore ?? 0),
      fluency: Math.round(pa?.FluencyScore ?? best.FluencyScore ?? 0),
      completeness: Math.round(pa?.CompletenessScore ?? best.CompletenessScore ?? 0),
    },
  };
}

/** Azure возвращает слова в нижнем регистре без пунктуации — возвращаем вид из фразы. */
function restoreDisplayText(words: WordResult[], reference: string): WordResult[] {
  const tokens = reference.split(/\s+/);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z']/g, "");
  let ti = 0;
  return words.map((w) => {
    for (let k = ti; k < tokens.length; k++) {
      if (norm(tokens[k]) === norm(w.text)) {
        ti = k + 1;
        return { ...w, text: tokens[k] };
      }
    }
    return w;
  });
}
