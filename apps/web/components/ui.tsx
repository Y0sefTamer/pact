"use client";

// Small, consumer-fintech UI kit. One place for button/section/status styling so
// the money screens stay consistent and mobile-first (390px).
//
// Brand: crimson is the only action colour, emerald is reserved for positive
// outcomes and approvals, obsidian carries the high-stakes moments.

import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "ghost-dark" | "danger" | "approve" | "approve-dark";
  size?: "md" | "sm";
  loading?: boolean;
};

export function Button({ variant = "primary", size = "md", loading, className = "", children, ...rest }: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson disabled:cursor-not-allowed disabled:opacity-50";
  const sizes = size === "sm" ? "px-4 py-2 text-sm" : "w-full px-5 py-4 text-base";
  const variants = {
    primary: "bg-crimson text-white hover:bg-crimson/90",
    secondary: "border border-hairline bg-white text-ink hover:bg-alabaster",
    ghost: "text-body-soft hover:bg-alabaster",
    "ghost-dark": "text-body-invert hover:bg-charcoal",
    danger: "border border-alert-line bg-alert-tint text-crimson hover:bg-white",
    approve: "bg-yield text-white hover:bg-yield-bright",
    "approve-dark": "bg-yield-bright text-ink hover:bg-yield",
  } as const;

  return (
    <button className={`${base} ${sizes} ${variants[variant]} ${className}`} disabled={loading || rest.disabled} {...rest}>
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden
      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

export function Card({
  children,
  className = "",
  tone = "light",
}: {
  children: ReactNode;
  className?: string;
  tone?: "light" | "dark";
}) {
  const tones = {
    light: "border-hairline bg-white text-body",
    dark: "border-charcoal bg-ink text-body-invert",
  } as const;
  return <section className={`rounded-2xl border p-5 ${tones[tone]} ${className}`}>{children}</section>;
}

export function SectionTitle({
  children,
  hint,
  tone = "light",
}: {
  children: ReactNode;
  hint?: ReactNode;
  tone?: "light" | "dark";
}) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2
        className={`font-display text-[15px] font-bold uppercase leading-[1.1] tracking-[-0.01em] ${
          tone === "dark" ? "text-white" : "text-ink"
        }`}
      >
        {children}
      </h2>
      {hint ? <span className={`text-xs ${tone === "dark" ? "text-muted-quiet" : "text-muted"}`}>{hint}</span> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = "light",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "light" | "dark";
}) {
  const tones = {
    light: "border-hairline bg-alabaster text-ink",
    dark: "border-charcoal bg-ink text-white",
  } as const;
  return (
    <div className={`rounded-xl border p-4 ${tones[tone]}`}>
      <div className={`eyebrow text-[11px] ${tone === "dark" ? "text-muted-quiet" : "text-muted"}`}>{label}</div>
      <div className="figure mt-2 text-[28px]">{value}</div>
      {sub ? <div className={`mt-1 text-xs ${tone === "dark" ? "text-body-invert" : "text-muted"}`}>{sub}</div> : null}
    </div>
  );
}

export type Status = { kind: "pending" | "success" | "error"; message: string } | null;

/** The three visible states every transaction has (AGENTS 4.8). */
export function StatusBanner({ status }: { status: Status }) {
  if (!status) return null;
  const styles = {
    pending: "border-hairline bg-alabaster text-body",
    success: "border-yield/40 bg-white text-ink",
    error: "border-alert-line bg-alert-tint text-crimson",
  } as const;
  const icon = {
    pending: null,
    success: <span aria-hidden className="text-yield">✓</span>,
    error: <span aria-hidden>!</span>,
  } as const;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`mt-3 flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${styles[status.kind]}`}
    >
      {status.kind === "pending" ? <Spinner /> : icon[status.kind]}
      <span>{status.message}</span>
    </div>
  );
}

export function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="eyebrow rounded-none border border-hairline bg-white px-2 py-1 text-[11px] text-muted">
      {children}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-hairline bg-alabaster px-4 py-6 text-center text-sm text-muted">
      {children}
    </p>
  );
}

/** Clean horizontal meter: crimson progress on an obsidian (or charcoal) track. */
export function Progress({
  percent,
  label,
  tone = "light",
}: {
  percent: number;
  label?: string;
  tone?: "light" | "dark";
}) {
  const width = Math.max(0, Math.min(100, Math.round(percent)));
  const track = tone === "dark" ? "border-charcoal bg-charcoal" : "border-hairline bg-ink";
  return (
    <div
      role="progressbar"
      aria-valuenow={width}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={`h-2 w-full overflow-hidden rounded-full border ${track}`}
    >
      <div className="h-full bg-crimson transition-[width] duration-500" style={{ width: `${width}%` }} />
    </div>
  );
}
