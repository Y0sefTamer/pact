import { Suspense } from "react";
import { NewPact } from "./new-pact";

const Skeleton = () => (
  <div className="mt-10 animate-pulse space-y-3">
    {[0, 1, 2].map((index) => (
      <div key={index} className="h-24 rounded-3xl bg-stone-200/70" />
    ))}
  </div>
);

export default function NewPactPage({ searchParams }: PageProps<"/new">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <NewPactFromParams searchParams={searchParams} />
    </Suspense>
  );
}

async function NewPactFromParams({ searchParams }: Pick<PageProps<"/new">, "searchParams">) {
  const params = await searchParams;
  return <NewPact showDemo={params.demo === "1"} />;
}
