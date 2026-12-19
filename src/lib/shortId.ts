// Короткий id вызова: /c/Ab3dEf7. Без похожих символов (0/O/o, 1/l/I/i) — ссылку можно продиктовать и перепечатать.
// Общий модуль клиента и сервера; генерация — в src/lib/server/shortId.ts.

export const SHORT_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
export const SHORT_LEN = 7;
/** id результата друга — длиннее: его не диктуют, а угадывать незачем. */
export const RESULT_ID_LEN = 10;

const SHORT_RE = new RegExp(`^[${SHORT_ALPHABET}]{6,8}$`);
const RESULT_RE = new RegExp(`^[${SHORT_ALPHABET}]{${RESULT_ID_LEN}}$`);

/** Короткая ссылка из базы (длинные подписанные ссылки — без базы и без результатов друзей). */
export function isShortId(v: unknown): boolean {
  return typeof v === "string" && SHORT_RE.test(v);
}

export function isResultId(v: unknown): v is string {
  return typeof v === "string" && RESULT_RE.test(v);
}
