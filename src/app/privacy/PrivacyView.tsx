"use client";

import { Card, Screen } from "@/components/ui";
import { rich, useT } from "@/lib/client/lang";

export function PrivacyView() {
  const t = useT();
  return (
    <Screen back="/start" title={t.privacy.title}>
      <Card className="px-5 py-4 text-[16px] font-bold leading-snug">{t.privacy.intro}</Card>
      {t.privacy.rows.map((r, i) => (
        <Card key={i} className="px-5 py-4">
          <h2 className="text-[18px] font-black">{r.what}</h2>
          <p className="mt-1 text-[15px] font-bold leading-snug text-ink/80">{r.where}</p>
          <p className="mt-1 text-[15px] font-bold leading-snug">{r.keep}</p>
        </Card>
      ))}
      <Card className="px-5 py-4 text-[15px] font-bold leading-snug">
        {rich(t.privacy.outro, {
          link: (
            <a href="https://github.com/Rauan228/Oki-Fluent-Twin/issues" className="underline decoration-2 underline-offset-2">
              {t.privacy.repo}
            </a>
          ),
        })}
      </Card>
    </Screen>
  );
}
