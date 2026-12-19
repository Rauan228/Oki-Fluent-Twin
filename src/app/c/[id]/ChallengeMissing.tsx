"use client";

import { Card, Icon, LinkBtn, Screen } from "@/components/ui";
import { useT } from "@/lib/client/lang";

/** Ссылка истекла, обрезана или подделана: объясняем и ведём на главную, а не показываем голый 404. */
export function ChallengeMissing() {
  const t = useT();
  return (
    <Screen back="/" title={t.challenge.missingTitle}>
      <img src="/img/types/mystery.webp" alt="" className="mx-auto -mb-6 w-[56%] max-w-[240px]" />
      <Card className="px-5 py-4 text-[17px] font-bold leading-snug" data-testid="challenge-missing">
        {t.challenge.missingText}
      </Card>
      <div className="mt-auto flex flex-col gap-3 pt-2">
        <LinkBtn href="/" variant="primary" size="lg">
          {t.challenge.home}
        </LinkBtn>
        <LinkBtn href="/demo" className="mx-auto !w-[86%]" icon={<Icon name="play" className="size-6 text-orange" />}>
          {t.common.seeExample}
        </LinkBtn>
      </div>
    </Screen>
  );
}
