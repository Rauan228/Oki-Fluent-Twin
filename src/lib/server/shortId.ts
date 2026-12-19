import "server-only";
import { randomBytes } from "node:crypto";
import { SHORT_ALPHABET, SHORT_LEN } from "../shortId";

export { isResultId, isShortId, RESULT_ID_LEN, SHORT_ALPHABET, SHORT_LEN } from "../shortId";

/** Равномерно по алфавиту: байты ≥ кратного длине алфавита отбрасываем, а не берём по модулю. */
export function newShortId(len = SHORT_LEN): string {
  const n = SHORT_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = "";
  while (out.length < len) {
    for (const b of randomBytes(len * 2)) {
      if (b < limit) out += SHORT_ALPHABET[b % n];
      if (out.length === len) break;
    }
  }
  return out;
}
