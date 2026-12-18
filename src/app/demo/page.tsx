"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card, LinkBtn, Screen, Spinner } from "@/components/ui";
import { startDemo } from "@/lib/client/demo";
import { useT } from "@/lib/client/lang";
import { loadIntegrations } from "@/lib/client/pipeline";

export default function DemoPage() {
  const router = useRouter();
  const t = useT();
  const [error, setError] = useState(false);
  useEffect(() => {
    void loadIntegrations();
    startDemo()
      .then(() => router.replace("/record"))
      .catch(() => setError(true));
  }, [router]);
  return (
    <Screen back="/" title={t.demo.title}>
      {error ? (
        <Card className="px-5 py-4 text-[16px] font-bold">
          {t.demo.missing}
          <LinkBtn href="/start" variant="primary" className="mt-3">{t.common.recordMe}</LinkBtn>
        </Card>
      ) : (
        <div className="grid flex-1 place-items-center text-white">
          <Spinner className="size-10" />
        </div>
      )}
    </Screen>
  );
}
