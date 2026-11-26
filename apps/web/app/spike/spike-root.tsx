"use client";

import dynamic from "next/dynamic";

// Pollar touches browser-only APIs while it builds its client, so the probe is
// never prerendered.
const SpikeClient = dynamic(() => import("./spike-client").then((mod) => mod.SpikeClient), {
  ssr: false,
  loading: () => <p className="text-sm text-zinc-500">Loading the probe…</p>,
});

export function SpikeRoot() {
  return <SpikeClient />;
}
