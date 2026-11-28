"use client";

// The Pact UI kit. One place for every brand primitive so the money screens stay
// consistent and mobile-first (390px).
//
// Brand rules this file enforces (docs/brand.md):
// - crimson is the money/action colour; emerald is only positive interest and
//   group approval, so it never becomes a second CTA colour;
// - the brand mark and step boxes are sharp; cards and inputs are 12-20px;
// - status is never colour-only: every badge and transaction state carries words.

import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link from "next/link";

type Surface = "light" | "dark";

// ---------------------------------------------------------------------------
// Buttons

/** primary = money action. secondary = quiet. support = affirmative vote. */
type ButtonVariant =
  | "primary"
  | "secondary"
  | "secondary-dark"
  | "support"
  | "support-dark"
  | "ghost"
  | "ghost-dark"
  | "danger"
  | "inverse";

/**
 * md is the full-width phone CTA; bar is the compact header CTA; lg is the
 * marketing CTA; sm is the inline quiet action.
 */
type ButtonSize = "md" | "sm" | "lg" | "bar";

const BUTTON_SIZES: Record<ButtonSize, string> = {
  md: "w-full px-5 py-4 text-base",
  sm: "px-4 py-2 text-sm",
  lg: "w-auto min-h-14 px-8 text-lg font-bold",
  bar: "min-h-11 px-5 text-base",
};

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-crimson text-white hover:bg-crimson/90",
  secondary: "border border-hairline bg-white text-ink hover:border-muted-quiet hover:bg-alabaster",
  "secondary-dark": "border border-body bg-transparent text-white hover:border-muted-quiet",
  // #16A34A carries white at only 3.3:1, so the affirmative button is emerald
  // with obsidian text (5.7:1) instead of a second white-on-colour button.
  support: "bg-yield text-ink hover:bg-yield-bright",
  "support-dark": "bg-yield-bright text-ink hover:bg-yield",
  ghost: "text-body-soft hover:bg-alabaster",
  "ghost-dark": "text-body-invert hover:bg-charcoal hover:text-white",
  danger: "border border-alert-line bg-alert-tint text-crimson hover:bg-white",
  inverse: "bg-ink text-white hover:bg-charcoal",
};

function buttonClass(variant: ButtonVariant, size: ButtonSize, className: string) {
  return [
    "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors",
    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson",
    "disabled:cursor-not-allowed disabled:opacity-40",
    BUTTON_SIZES[size],
    BUTTON_VARIANTS[variant],
    className,
  ].join(" ");
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
};

export function Button({ variant = "primary", size = "md", loading, className = "", children, ...rest }: ButtonProps) {
  return (
    <button className={buttonClass(variant, size, className)} disabled={loading || rest.disabled} {...rest}>
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

/** The same button, as a link. Never nest a <button> inside an <a>. */
export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className = "",
  children,
}: {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden
      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
    />
  );
}

// ---------------------------------------------------------------------------
// Typography

export function Eyebrow({
  children,
  tone = "light",
  className = "",
}: {
  children: ReactNode;
  /** brand = crimson, for section labels on light grounds only. */
  tone?: Surface | "brand";
  className?: string;
}) {
  const colour = tone === "dark" ? "text-muted-quiet" : tone === "brand" ? "text-crimson" : "text-muted";
  return <p className={`eyebrow ${colour} ${className}`}>{children}</p>;
}

const MONEY_SIZES = {
  hero: "text-[52px] sm:text-[64px]",
  xl: "text-[40px] sm:text-[44px]",
  lg: "text-[30px]",
  md: "text-[22px]",
} as const;

/** A dollar figure. Tabular by default so ticking values do not shift the layout. */
export function Money({
  children,
  size = "lg",
  tone = "light",
  positive = false,
  className = "",
}: {
  children: ReactNode;
  size?: keyof typeof MONEY_SIZES;
  tone?: Surface;
  positive?: boolean;
  className?: string;
}) {
  const colour = positive ? (tone === "dark" ? "text-yield-bright" : "text-yield-deep") : tone === "dark" ? "text-white" : "text-ink";
  return <span className={`figure block tabular-nums ${MONEY_SIZES[size]} ${colour} ${className}`}>{children}</span>;
}

// ---------------------------------------------------------------------------
// Surfaces

export function Card({
  children,
  className = "",
  tone = "light",
  pad = "md",
}: {
  children: ReactNode;
  className?: string;
  /** quiet = alabaster card on white. raised = charcoal card on obsidian. */
  tone?: Surface | "quiet" | "raised";
  pad?: "md" | "lg" | "xl";
}) {
  const tones = {
    light: "border-hairline bg-white text-body",
    quiet: "border-hairline bg-alabaster text-body",
    dark: "border-charcoal bg-ink text-body-invert",
    raised: "border-charcoal bg-charcoal text-body-invert",
  } as const;
  const pads = { md: "p-5", lg: "p-8", xl: "p-10" } as const;
  return <section className={`rounded-2xl border ${pads[pad]} ${tones[tone]} ${className}`}>{children}</section>;
}

export function SectionTitle({
  children,
  hint,
  tone = "light",
}: {
  children: ReactNode;
  hint?: ReactNode;
  tone?: Surface;
}) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-3">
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
  tone?: Surface;
}) {
  const tones = {
    light: "border-hairline bg-alabaster text-ink",
    dark: "border-charcoal bg-charcoal text-white",
  } as const;
  return (
    <div className={`rounded-xl border p-4 ${tones[tone]}`}>
      <div className={`eyebrow text-[11px] ${tone === "dark" ? "text-muted-quiet" : "text-muted"}`}>{label}</div>
      <div className="figure mt-2 text-[28px] tabular-nums">{value}</div>
      {sub ? <div className={`mt-1 text-xs ${tone === "dark" ? "text-body-invert" : "text-muted"}`}>{sub}</div> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-hairline bg-white px-4 py-8 text-center text-sm text-muted">
      {children}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Status

type BadgeTone = "neutral" | "positive" | "alert";

/** Phase or member status. Sharp, uppercase, always words + colour. */
export function StatusBadge({
  children,
  tone = "neutral",
  on = "light",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  on?: Surface;
}) {
  const styles: Record<Surface, Record<BadgeTone, string>> = {
    light: {
      neutral: "border-hairline bg-white text-muted",
      positive: "border-yield/30 bg-white text-yield-deep",
      alert: "border-alert-line bg-alert-tint text-crimson",
    },
    dark: {
      neutral: "border-charcoal bg-charcoal text-muted-quiet",
      positive: "border-yield-bright/30 bg-charcoal text-yield-bright",
      // crimson text fails on obsidian, so the alert badge is a crimson fill.
      alert: "border-crimson bg-crimson text-white",
    },
  };
  return (
    <span className={`eyebrow inline-flex rounded-none border px-2 py-1 text-[11px] ${styles[on][tone]}`}>
      {children}
    </span>
  );
}

export type TxStatus = { kind: "pending" | "success" | "error"; message: string } | null;

/** The three visible states every transaction has (AGENTS 4.8). */
export function TxState({ status, on = "light" }: { status: TxStatus; on?: Surface }) {
  if (!status) return null;

  const frame: Record<Surface, Record<NonNullable<TxStatus>["kind"], string>> = {
    light: {
      pending: "border-hairline bg-alabaster text-body",
      success: "border-yield/30 bg-white text-ink",
      error: "border-alert-line bg-alert-tint text-crimson",
    },
    dark: {
      pending: "border-charcoal bg-charcoal text-body-invert",
      success: "border-yield-bright/30 bg-charcoal text-white",
      error: "border-crimson bg-crimson text-white",
    },
  };

  const mark = {
    pending: <Spinner />,
    success: (
      <span aria-hidden className={`font-display text-[15px] ${on === "dark" ? "text-yield-bright" : "text-yield-deep"}`}>
        ✓
      </span>
    ),
    error: (
      <span aria-hidden className="font-display text-[15px]">
        !
      </span>
    ),
  } as const;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mt-3 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${frame[on][status.kind]}`}
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-none border border-current">{mark[status.kind]}</span>
      <span>{status.message}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Progress

/**
 * Horizontal bar. `split` is the interest motif: 70% crimson for your share,
 * 30% obsidian for the reserve that funds the group bonus.
 * Pick `tone` by the track you need to sit on: dark tracks are charcoal, light
 * tracks are obsidian.
 */
export function ProgressBar({
  percent,
  label,
  tone = "light",
  split = false,
  thickness = "thin",
  className = "",
}: {
  percent: number;
  label?: string;
  tone?: Surface;
  split?: boolean;
  thickness?: "thin" | "thick";
  className?: string;
}) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  const track = tone === "dark" ? "bg-charcoal" : "bg-ink";
  const height = thickness === "thick" ? "h-4" : "h-2";
  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={`flex ${height} w-full overflow-hidden rounded-none ${track} ${className}`}
    >
      {split ? (
        <>
          <div className="h-full w-[70%] bg-crimson" />
          <div className={`h-full w-[30%] ${tone === "dark" ? "bg-muted-quiet" : "bg-ink"}`} />
        </>
      ) : (
        <div
          className="h-full bg-crimson transition-[width] duration-500 motion-reduce:transition-none"
          style={{ width: `${value}%` }}
        />
      )}
    </div>
  );
}
