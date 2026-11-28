"use client";

import { formatDuration } from "@/lib/pact/format";
import { useNow } from "@/lib/use-clock";

/** Live countdown to a unix timestamp; renders nothing until mounted (no SSR drift). */
export function Countdown({
  to,
  label,
  className = "",
}: {
  to: number;
  label?: string;
  className?: string;
}) {
  const now = useNow();
  const remaining = now === null ? null : Math.max(0, to - now);

  return (
    <span className={`tabular-nums ${className}`}>
      {label ? <span className="text-stone-500">{label} </span> : null}
      {remaining === null ? "…" : formatDuration(remaining)}
    </span>
  );
}
