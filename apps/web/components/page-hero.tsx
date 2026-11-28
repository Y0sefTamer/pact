import type { ReactNode } from "react";
import { Eyebrow } from "./ui";

/**
 * The obsidian opening band every app screen shares with the landing hero:
 * two faint rings, a crimson eyebrow with its square, an Oswald headline and
 * one short line of body copy. `aside` puts a card on the right from lg up.
 */
export function PageHero({
  eyebrow,
  title,
  body,
  aside,
  above,
}: {
  eyebrow: string;
  title: ReactNode;
  body?: ReactNode;
  aside?: ReactNode;
  /** Sits above the eyebrow: a back link, usually. */
  above?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden bg-ink">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-[220px] -top-[160px] h-[720px] w-[720px] rounded-full border border-charcoal"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-[60px] top-5 h-[420px] w-[420px] rounded-full border border-charcoal"
      />
      <div className="relative mx-auto w-full max-w-[1000px] px-6 pb-14 pt-10 sm:px-8 lg:pb-20 lg:pt-16">
        <div className={aside ? "grid items-start gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16" : ""}>
          <div>
            {above}
            <Eyebrow tone="dark" className={above ? "mt-6 flex items-center gap-2.5" : "flex items-center gap-2.5"}>
              <span aria-hidden className="inline-block h-2.5 w-2.5 bg-crimson" />
              {eyebrow}
            </Eyebrow>
            <h1 className="display mt-5 text-[clamp(40px,6vw,72px)] text-white">{title}</h1>
            {body ? (
              <p className="mt-5 max-w-[52ch] text-base leading-relaxed text-body-invert sm:text-[18px]">{body}</p>
            ) : null}
          </div>
          {aside ? <div className="min-w-0">{aside}</div> : null}
        </div>
      </div>
    </section>
  );
}
