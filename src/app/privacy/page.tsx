import type { Metadata } from "next";
import { dict } from "@/lib/i18n";
import { serverLang } from "@/lib/i18n/server";
import { PrivacyView } from "./PrivacyView";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dict(await serverLang()).meta.privacyTitle };
}

// Что и куда уходит (ТЗ §7). Держать в соответствии с кодом: src/lib/server/*, deploy/nginx. Тексты — в словарях (privacy).
export default function PrivacyPage() {
  return <PrivacyView />;
}
