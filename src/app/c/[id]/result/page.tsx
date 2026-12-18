import { Suspense } from "react";
import { ResultView } from "./ResultView";

export default function ChallengeResultPage({ params }: PageProps<"/c/[id]/result">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResultView id={id} />;
}
