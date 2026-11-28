import { Suspense } from "react";
import { PactScreen } from "./pact-screen";

const Skeleton = () => (
  <div className="mt-10 animate-pulse space-y-3">
    {[0, 1, 2].map((index) => (
      <div key={index} className="h-24 rounded-3xl bg-stone-200/70" />
    ))}
  </div>
);

export default function PactPage({ params }: PageProps<"/pact/[pact]">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <PactFromParams params={params} />
    </Suspense>
  );
}

async function PactFromParams({ params }: Pick<PageProps<"/pact/[pact]">, "params">) {
  const { pact } = await params;
  return <PactScreen address={pact} />;
}
