import { describe, expect, it } from "vitest";
import { hintFor } from "@/lib/analysis";
import { dict, langFromAcceptLanguage, langFromLocale, LANGS, localizeDna } from "@/lib/i18n";
import { computeSpeakingType } from "@/lib/speakingType";
import { coachLine, pairLine, typeTitle } from "@/lib/speakingTypes";

// Словари: одинаковые ключи и форма значений во всех языках, без пустых строк.

type Leaf = { path: string; kind: "string" | "function" | "array"; size: number };

/** Плоский список листьев: путь → тип и размер (длина массива, число аргументов функции). */
function leaves(v: unknown, path = ""): Leaf[] {
  if (typeof v === "string") return [{ path, kind: "string", size: 0 }];
  if (typeof v === "function") return [{ path, kind: "function", size: v.length }];
  if (Array.isArray(v)) return [{ path, kind: "array", size: v.length }, ...v.flatMap((x, i) => leaves(x, `${path}[${i}]`))];
  return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => leaves(x, path ? `${path}.${k}` : k));
}

/** Пробные аргументы: число и строка дают непустой результат у любой функции словаря. */
function sample(fn: (...a: unknown[]) => unknown): unknown {
  const args = Array.from({ length: fn.length }, (_, i) => (i % 2 ? "x" : 3));
  try {
    return fn(...args);
  } catch {
    return (fn as (...a: unknown[]) => unknown)(...args.map(() => "x"));
  }
}

function strings(v: unknown, path = ""): [string, string][] {
  if (typeof v === "string") return [[path, v]];
  if (typeof v === "function") {
    const out = sample(v as (...a: unknown[]) => unknown);
    return typeof out === "string" ? [[`${path}()`, out]] : [];
  }
  if (Array.isArray(v)) return v.flatMap((x, i) => strings(x, `${path}[${i}]`));
  return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => strings(x, path ? `${path}.${k}` : k));
}

describe("словари", () => {
  const ru = leaves(dict("ru"));

  for (const lang of LANGS) {
    it(`${lang}: те же ключи и форма значений, что у ru`, () => {
      expect(leaves(dict(lang))).toEqual(ru);
    });

    it(`${lang}: нет пустых строк`, () => {
      const empty = strings(dict(lang)).filter(([, s]) => !s.trim());
      expect(empty).toEqual([]);
    });
  }

  it("en и kk действительно переведены: не совпадают с ru в большинстве строк", () => {
    const base = new Map(strings(dict("ru")));
    for (const lang of ["en", "kk"] as const) {
      const all = strings(dict(lang));
      const same = all.filter(([p, s]) => base.get(p) === s);
      expect(same.length / all.length).toBeLessThan(0.1);
    }
  });

  it("в kk есть казахские буквы (шрифт должен их покрывать)", () => {
    const text = strings(dict("kk")).map(([, s]) => s).join(" ");
    expect(text).toMatch(/[әғқңөұүһі]/);
  });
});

describe("выбор языка", () => {
  it("локаль браузера: kk → kk, ru/uk/be → ru, остальное → en, пусто → ru", () => {
    expect(langFromLocale("kk-KZ")).toBe("kk");
    expect(langFromLocale("ru-RU")).toBe("ru");
    expect(langFromLocale("uk")).toBe("ru");
    expect(langFromLocale("be-BY")).toBe("ru");
    expect(langFromLocale("en-US")).toBe("en");
    expect(langFromLocale("de")).toBe("en");
    expect(langFromLocale("")).toBe("ru");
    expect(langFromAcceptLanguage("kk-KZ,kk;q=0.9,ru;q=0.8")).toBe("kk");
    expect(langFromAcceptLanguage(null)).toBe("ru");
  });
});

describe("тексты в логике", () => {
  it("подсказки по звукам есть на всех языках", () => {
    for (const lang of LANGS) {
      for (const ph of ["w", "v", "θ", "ð", "s"])
        for (const v of ["ok", "lip-teeth", "rounded", "no-contact", "no-tongue", "closed", "unknown"] as const)
          expect(hintFor(ph, v, "v", lang).length).toBeGreaterThan(10);
    }
    expect(hintFor("w", "ok", "v", "en")).toMatch(/^Sounded like \/v\//);
  });

  it("Speaking Type: улики и значки на языке интерфейса", () => {
    const input = { retakes: 1, quiz: { tempo: 1, mouth: 0, start: 1, tone: 1 }, coach: [{ close: 40 }, { close: 50 }, { close: 70 }], twinPlays: 4, langsTried: 2, reveal4: true, noFace: true };
    const ru = computeSpeakingType({ ...input, lang: "ru" });
    const kk = computeSpeakingType({ ...input, lang: "kk" });
    expect(kk.code).toBe(ru.code);
    expect(ru.axes[0].evidence.join()).toMatch(/Ответ/);
    expect(kk.axes[0].evidence.join()).toMatch(/Жауап/);
    expect(kk.badges.map((b) => b.text).join()).toMatch(/Табандылық|Полиглот/);
    expect(typeTitle(kk.code, "en")).not.toBe(typeTitle(kk.code, "ru"));
    expect(coachLine("S", "good", { word: "Wow", sound: "/w/", close: 85, delta: 20 }, "kk")).toContain("85%");
    expect(pairLine("FABH", "FABS", "en").line).toMatch(/coach/);
  });

  it("Accent DNA примера (русская) переводится словарём, чужие строки остаются", () => {
    const demo = { regions: [{ name: "Россия", pct: 70 }, { name: "Техас", pct: 30 }], enemy: "/w/", joke: "Губы любят /v/." };
    const en = localizeDna(demo, "en");
    expect(en.regions.map((r) => r.name)).toEqual(["Russia", "Техас"]);
    expect(en.joke).toBe("Your lips love /v/.");
    expect(localizeDna(demo, "ru")).toBe(demo);
  });
});
