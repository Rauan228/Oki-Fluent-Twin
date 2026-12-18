"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card, LinkBtn, Screen, Spinner } from "@/components/ui";
import { startDemo } from "@/lib/client/demo";
import { loadIntegrations } from "@/lib/client/pipeline";

export default function DemoPage() {
  const router = useRouter();
  const [error, setError] = useState(false);
  useEffect(() => {
    void loadIntegrations();
    startDemo()
      .then(() => router.replace("/record"))
      .catch(() => setError(true));
  }, [router]);
  return (
    <Screen back="/" title="Пример">
      {error ? (
        <Card className="px-5 py-4 text-[16px] font-bold">
          Демо-набор ещё не загружен (нет public/demo/manifest.json).
          <LinkBtn href="/start" variant="primary" className="mt-3">Записать себя</LinkBtn>
        </Card>
      ) : (
        <div className="grid flex-1 place-items-center text-white">
          <Spinner className="size-10" />
        </div>
      )}
    </Screen>
  );
}
