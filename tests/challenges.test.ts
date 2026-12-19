import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as createRoute } from "@/app/api/challenge/route";
import { GET as getRoute } from "@/app/api/challenge/[id]/route";
import { POST as ownerRoute } from "@/app/api/challenge/[id]/owner/route";
import { POST as resultsRoute } from "@/app/api/challenge/[id]/results/route";
import { CHALLENGE_ROLE_BOOT } from "@/lib/challengeLocal";
import { CHALLENGE_TTL_MS, MAX_RESULTS, openSqliteStore, setChallengeStore, type SqliteChallengeStore } from "@/lib/server/challengeStore";
import { cardFromInput, cleanName, createChallenge, getChallenge, ownerResults, submitResult } from "@/lib/server/challenges";
import { isResultId, isShortId, newShortId, SHORT_ALPHABET } from "@/lib/server/shortId";
import { sign } from "@/lib/server/token";
import type { Challenge } from "@/lib/types";

// Вызовы: хранилище (SQLite в памяти), короткие id, совместимость со старыми ссылками, API и ключ автора.

let now = Date.UTC(2026, 11, 19);
const clock = () => now;
let store: SqliteChallengeStore;

beforeEach(async () => {
  now = Date.UTC(2026, 11, 19);
  store = await openSqliteStore(":memory:", clock);
  setChallengeStore(store);
});
afterEach(() => setChallengeStore(null));

const card = (over: Partial<Challenge> = {}): Omit<Challenge, "id"> => ({
  name: "Арман",
  score: 65,
  phraseId: "wv",
  hardPhoneme: "w",
  speakingType: "FABH",
  createdAt: now,
  ...over,
});

const ip = (n: number) => ({ "x-forwarded-for": `10.0.0.${n}` });
const json = (body: unknown, headers: Record<string, string> = ip(1)) =>
  new Request("http://x/api", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("короткий id", () => {
  it("6–8 символов без похожих букв и цифр", () => {
    expect(SHORT_ALPHABET).not.toMatch(/[01lIoOi]/);
    const ids = new Set(Array.from({ length: 2000 }, () => newShortId()));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(isShortId(id)).toBe(true);
    expect(isShortId("Ab12Cd")).toBe(false); // 1 — нет в алфавите
    expect(isShortId("abc")).toBe(false);
    expect(isShortId("eyJuIjoi~x")).toBe(false);
    expect(isResultId(newShortId(10))).toBe(true);
  });
});

describe("хранилище", () => {
  it("создаёт, читает, принимает и перечисляет результаты", async () => {
    const id = await store.create(card(), "owner-hash");
    expect(isShortId(id)).toBe(true);
    expect(await store.get(id)).toMatchObject({ id, name: "Арман", score: 65, speakingType: "FABH" });
    const a = await store.saveResult(id, { name: "Аружан", score: 72, hardPhoneme: "θ", speakingType: "PMC", demo: false }, "t1");
    now += 1000;
    const b = await store.saveResult(id, { name: "", score: 40, hardPhoneme: "", demo: false }, "t2");
    expect(a).toHaveProperty("id");
    expect(b).toHaveProperty("id");
    const list = await store.listResults(id);
    expect(list.map((r) => r.score)).toEqual([40, 72]); // новые сверху
    expect(list[1]).toMatchObject({ name: "Аружан", speakingType: "PMC", hardPhoneme: "θ" });
    expect(list[0].speakingType).toBeUndefined();
  });

  it("свой результат правится по ключу, чужим ключом — нет", async () => {
    const id = await store.create(card(), "h");
    const r = (await store.saveResult(id, { name: "A", score: 50, hardPhoneme: "w", demo: false }, "mine")) as { id: string };
    expect(await store.saveResult(id, { name: "A", score: 50, hardPhoneme: "w", speakingType: "FABS", demo: false }, "mine", r.id)).toEqual({ id: r.id });
    expect(await store.saveResult(id, { name: "X", score: 99, hardPhoneme: "w", demo: false }, "other", r.id)).toBe("forbidden");
    const list = await store.listResults(id);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ score: 50, speakingType: "FABS" });
  });

  it("не больше MAX_RESULTS результатов на вызов", async () => {
    const id = await store.create(card(), "h");
    for (let i = 0; i < MAX_RESULTS; i++) await store.saveResult(id, { name: `f${i}`, score: i, hardPhoneme: "", demo: false }, `t${i}`);
    expect(await store.saveResult(id, { name: "late", score: 1, hardPhoneme: "", demo: false }, "late")).toBe("full");
  });

  it("TTL 30 дней: истёкший не читается, уборка удаляет вызов вместе с результатами", async () => {
    const id = await store.create(card(), "h");
    await store.saveResult(id, { name: "A", score: 1, hardPhoneme: "", demo: false }, "t");
    now += CHALLENGE_TTL_MS - 1000;
    expect(await store.get(id)).not.toBeNull();
    now += 2000;
    expect(await store.get(id)).toBeNull();
    expect(await store.ownerHash(id)).toBeNull();
    expect(await store.sweep()).toBe(1);
    expect(await store.listResults(id)).toEqual([]);
    expect(await store.saveResult(id, { name: "B", score: 1, hardPhoneme: "", demo: false }, "t2")).toBe("missing");
  });
});

describe("вызов и ключ автора", () => {
  it("с базой — короткий id и ключ; лента только по своему ключу", async () => {
    const { id, ownerToken } = await createChallenge(card());
    expect(isShortId(id)).toBe(true);
    expect(ownerToken).toMatch(/^[\w-]{30,}$/);
    const r = await submitResult(id, { name: "Друг", score: 80, hardPhoneme: "w", speakingType: "PACH" });
    expect(r).toMatchObject({ id: expect.any(String), token: expect.any(String) });
    expect(await ownerResults(id, ownerToken)).toHaveLength(1);
    expect(await ownerResults(id, "x".repeat(32))).toBeNull();
    expect(await ownerResults(id, undefined)).toBeNull();
    // Ключ одного вызова не открывает другой.
    const other = await createChallenge(card({ name: "Другой" }));
    expect(await ownerResults(other.id, ownerToken)).toBeNull();
  });

  it("повторная отправка с ключом результата уточняет его, а не добавляет", async () => {
    const { id, ownerToken } = await createChallenge(card());
    const first = (await submitResult(id, { name: "A", score: 70, hardPhoneme: "w" })) as { id: string; token: string };
    await submitResult(id, { name: "A", score: 70, hardPhoneme: "w", speakingType: "FMBH", resultId: first.id, token: first.token });
    const list = await ownerResults(id, ownerToken);
    expect(list).toHaveLength(1);
    expect(list![0].speakingType).toBe("FMBH");
  });

  it("пример не портит живые вызовы: результат «demo» принимается только у вызова из примера", async () => {
    const live = await createChallenge(card());
    expect(await submitResult(live.id, { name: "A", score: 90, hardPhoneme: "w", demo: true })).toBe("demo");
    const demo = await createChallenge(card({ demo: true }));
    expect(await submitResult(demo.id, { name: "A", score: 90, hardPhoneme: "w", demo: true })).toHaveProperty("id");
    expect((await ownerResults(demo.id, demo.ownerToken))![0].demo).toBe(true);
  });

  it("без базы — подписанная ссылка, без ключа и без результатов", async () => {
    setChallengeStore(null);
    const { id, ownerToken } = await createChallenge(card({ name: "Аружан", score: 82, phraseId: "th", hardPhoneme: "θ" }));
    expect(ownerToken).toBeUndefined();
    expect(id).toContain("~");
    expect(await getChallenge(id)).toMatchObject({ name: "Аружан", score: 82, phraseId: "th", hardPhoneme: "θ" });
    expect(await getChallenge(id.slice(0, -2) + "AA")).toBeNull();
    expect(await submitResult(id, { name: "A", score: 1 })).toBe("missing");
  });
});

describe("старые длинные ссылки", () => {
  it("открываются и с базой, в том числе в URL-кодировке; истёкшие и подделанные — нет", async () => {
    const old = { n: "Рауан", s: 65, p: "wv", h: "w", r: [["Россия", 70]], e: "/w/", j: "шутка", y: "FAB", t: now };
    const id = sign(old).replace(".", "~");
    expect(await getChallenge(id)).toMatchObject({ name: "Рауан", score: 65, speakingType: "FAB", accentDna: { regions: [{ name: "Россия", pct: 70 }] } });
    expect(await getChallenge(encodeURIComponent(id))).not.toBeNull();
    // Ссылка без типа (до Speaking Type).
    const noType = sign({ n: "A", s: 1, p: "th", h: "θ", t: now }).replace(".", "~");
    expect((await getChallenge(noType))?.speakingType).toBeUndefined();
    const expired = sign({ ...old, t: Date.now() - CHALLENGE_TTL_MS - 1000 }).replace(".", "~");
    expect(await getChallenge(expired)).toBeNull();
    expect(await getChallenge(sign({ ...old, p: "zz" }).replace(".", "~"))).toBeNull();
    expect(await getChallenge("%E0%A4%A")).toBeNull();
  });
});

describe("очистка ввода", () => {
  it("имя: без управляющих символов, ссылок и телефонов, не длиннее 24", () => {
    expect(cleanName("  Арман  ")).toBe("Арман");
    expect(cleanName("Ә<script>")).toBe("Ә script");
    expect(cleanName("a‮b\u0000c")).toBe("a b c");
    expect(cleanName("Иван +7 701 123 45 67")).toBe("Иван");
    expect(cleanName("go to https://evil.com")).not.toMatch(/https|\.com/);
    expect(Array.from(cleanName("я".repeat(100)))).toHaveLength(24);
    expect(cleanName("Аружан 🐱")).toBe("Аружан 🐱");
  });

  it("карточка: балл 0–100, фраза из списка, лишние поля и превью отброшены", () => {
    const c = cardFromInput({ name: "A", score: 500, phraseId: "wv", hardPhoneme: "<b>", speakingType: "XXXX", preview: "data:image/jpeg;base64,AAA", extra: 1 });
    expect(c).toMatchObject({ name: "A", score: 100, hardPhoneme: "" });
    expect(c?.speakingType).toBeUndefined();
    expect(c).not.toHaveProperty("preview");
    expect(c).not.toHaveProperty("extra");
    expect(cardFromInput({ name: "A", phraseId: "zz" })).toBeNull();
    expect(cardFromInput({ name: "   ", phraseId: "wv" })).toBeNull();
    expect(cardFromInput(null)).toBeNull();
  });

});

describe("API", () => {
  it("создание → чтение → результат друга → лента автора", async () => {
    const res = await createRoute(json({ name: "Арман", score: 65, phraseId: "wv", hardPhoneme: "w", speakingType: "FABH" }));
    expect(res.status).toBe(200);
    const { id, url, ownerToken } = (await res.json()) as { id: string; url: string; ownerToken: string };
    expect(url).toBe(`/c/${id}`);
    const pub = (await (await getRoute(new Request("http://x"), ctx(id))).json()) as Record<string, unknown>;
    expect(pub).toMatchObject({ name: "Арман", score: 65 });
    expect(JSON.stringify(pub)).not.toContain(ownerToken);
    expect(JSON.stringify(pub)).not.toContain("owner");

    const r = await resultsRoute(json({ name: "Аружан", score: 72, hardPhoneme: "θ", speakingType: "PMCS" }, ip(2)), ctx(id));
    expect(r.status).toBe(200);
    const feed = await ownerRoute(json({ ownerToken }), ctx(id));
    expect(((await feed.json()) as { results: unknown[] }).results).toHaveLength(1);
    expect((await ownerRoute(json({ ownerToken: "nope-nope-nope-nope-nope" }), ctx(id))).status).toBe(403);
    expect((await getRoute(new Request("http://x"), ctx("zzzzzzz"))).status).toBe(404);
  });

  it("кривой ввод: 400, несуществующий вызов: 404, огромное тело: 400", async () => {
    expect((await createRoute(json("not json"))).status).toBe(400);
    expect((await createRoute(json([1, 2]))).status).toBe(400);
    expect((await createRoute(json({ name: "", phraseId: "wv" }))).status).toBe(400);
    expect((await createRoute(json({ name: "A".repeat(10_000), phraseId: "wv" }))).status).toBe(400);
    expect((await resultsRoute(json({ score: 1 }), ctx("abcdefg"))).status).toBe(404);
    expect((await resultsRoute(json("{"), ctx("abcdefg"))).status).toBe(400);
    expect((await ownerRoute(json({}), ctx("abcdefg"))).status).toBe(403);
  });

  it("лимит на IP: создание вызовов", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 22; i++) codes.push((await createRoute(json({ name: "A", score: 1, phraseId: "wv" }, ip(77)))).status);
    expect(codes.filter((c) => c === 200)).toHaveLength(20);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("скрипт роли на /c/<id>", () => {
  const run = (pathname: string, stored: unknown) => {
    const attrs: Record<string, string> = {};
    const document = { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v), removeAttribute: () => undefined } };
    vm.runInNewContext(CHALLENGE_ROLE_BOOT, { location: { pathname }, localStorage: { getItem: () => JSON.stringify(stored) }, document, setTimeout: () => 0 });
    return attrs["data-ch-role"];
  };
  it("автор, прошедший и новый друг; другие страницы не трогает", () => {
    expect(run("/c/AbcDEF7", { own: { AbcDEF7: {} } })).toBe("owner");
    expect(run("/c/AbcDEF7", { played: { AbcDEF7: {} } })).toBe("played");
    expect(run("/c/AbcDEF7", { own: { Other77: {} } })).toBeUndefined();
    expect(run("/share", { own: { share: {} } })).toBeUndefined();
  });
});
