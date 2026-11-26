import type { Metadata } from "next";
import { SpikeClient } from "./spike-client";

export const metadata: Metadata = {
  title: "Pollar spike — Pact",
  description: "Throwaway Batch 0 probe: login, sponsored USDC transfer into a PDA-owned token account.",
};

export default function SpikePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 p-5">
      <header className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-zinc-500 uppercase">Batch 0 · throwaway probe</p>
        <h1 className="text-2xl font-semibold tracking-tight">Pollar × Pact spike</h1>
        <p className="text-sm text-zinc-600">
          Login, then move test USDC from the Pollar wallet into a Pact vault token account owned by a
          program PDA.
        </p>
      </header>
      <SpikeClient />
    </main>
  );
}
