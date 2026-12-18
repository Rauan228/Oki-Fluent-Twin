import "server-only";
import { cookies, headers } from "next/headers";
import { isLang, LANG_KEY, langFromAcceptLanguage, type Lang } from "./index";

/**
 * Язык для серверных компонентов и generateMetadata: сохранённый выбор (cookie) → подсказка (?lang= в ссылке-вызове)
 * → Accept-Language → ru. Читает запрос, поэтому маршрут рендерится на запрос.
 */
export async function serverLang(hint?: string | string[] | null): Promise<Lang> {
  const saved = (await cookies()).get(LANG_KEY)?.value;
  if (isLang(saved)) return saved;
  if (isLang(hint)) return hint;
  return langFromAcceptLanguage((await headers()).get("accept-language"));
}
