# Pact brand spec

The single reference for every screen in `apps/web`. Batch U (UI redesign) restyles the app against
this document; presentation only, no behaviour changes.

Vibe: **high-contrast editorial minimalism**. 40–50% of every screen is whitespace or dark negative
space. One clear focus per screen — one hero figure, one primary action.

## Colour

Tokens live in `apps/web/app/globals.css` under `@theme` (Tailwind v4). Components use the token
utility names only; a literal hex value in a component is a bug, with one exception (see below).

| Token | Hex | Role |
|---|---|---|
| `crimson` | `#C80000` | Brand, CTA, logo, progress fills |
| `ink` (obsidian) | `#0D0E11` | Dark ground, hero cards |
| `charcoal` | `#1E293B` | Elevated dark surface |
| `white` | `#FFFFFF` | Light card surface |
| `alabaster` | `#F8FAFC` | Page ground |
| `hairline` | `#E2E8F0` | 1px separators, card borders |
| `muted` | `#64748B` | Muted text on light |
| `muted-quiet` | `#94A3B8` | Muted text on dark |
| `body` | `#334155` | Body text on light |
| `body-soft` | `#475569` | Secondary body text on light |
| `body-invert` | `#CBD5E1` | Body text on dark |
| `yield` | `#16A34A` | Positive interest / completion, light surfaces |
| `yield-bright` | `#22C55E` | Positive interest / completion, dark surfaces |
| `yield-deep` | `#15803D` | Small positive text on white (`#16A34A` is only 3.3:1 there) |
| `alert-tint` | `#FEF2F2` | Soft alert background |
| `alert-line` | `#FECACA` | Soft alert border |

### Contrast rules

- **Crimson text on obsidian fails** for small text. On dark surfaces crimson is allowed only as:
  a fill carrying white text, large bold display text, or a progress bar.
- Small emerald text on white is borderline. Keep exact `#16A34A` for large figures and icons;
  small green text uses a darker green (`yield` at body size on white is for icons/labels ≥ 14px bold
  only — otherwise use `body` and let the arrow/icon carry the meaning).
- Every text/background pairing must clear WCAG AA (4.5:1 body, 3:1 large text and UI borders).

### The one exception to "no hex in components"

`apps/web/app/recap/[pact]/opengraph-image.tsx` renders through Satori, which does not resolve CSS
variables or Tailwind classes. That file is the **only** place literal hex values are permitted, and
they must match the table above.

## Typography

`next/font/google` in `app/layout.tsx`.

- **Oswald 700**, uppercase, `letter-spacing: -0.01em`, `line-height: 1.1` — wordmark, headlines,
  big dollar figures, stats. Utility class `.display` / `.figure`.
- **Inter 400 / 600 / 700** — body and UI. Utility class `font-sans`.
- **Eyebrows** — 14px (11–12px is allowed only inside dense cards), bold, uppercase, `0.08em`
  tracking. Utility class `.eyebrow`.
- Money always uses `tabular-nums` so ticking values do not shift layout.

The `frontend-design` skill discourages all-caps labels. This spec requires them; the spec wins.

## Logo and badge

Coded, never an image file. Solid `#C80000` rectangle, radius **0**, white uppercase `PACT` in
Oswald 700. Header badge padding `6px 14px`. **Never a pill.**

## Shape

- Brand mark and step-number boxes: **0px radius**.
- Cards, inputs, phone-style containers: **12–20px radius**.
- No heavy borders or shadows. Separate surfaces with surface contrast plus 1px hairline borders.
- Motifs: horizontal progress bars (70% crimson / 30% obsidian for the interest split); minimal
  monochrome rings or nodes for the circle.
- Dark surfaces for high-stakes moments: splash, active balance, voter card, maturity.
  Light surfaces for browsing, rules and the social wall.

## Copy

| Say | Not |
|---|---|
| Deposit | principal, stake |
| Interest | yield, APY, BPS |
| Group Bonus | reserve distribution |
| Leave early | early exit |
| Ask the group for help | request waiver |

Never show BPS, indices, `SCALE` or addresses in the main UI. A collapsed "Details" drawer may.

Money moves are described by what the person gets: "You keep every dollar you put in."

Pollar is on fallback rung 3 (`docs/pollar-spike.md`): Pollar handles onboarding, funding and
transfers; join, leave and waiver votes need a Wallet Standard wallet. Copy must stay honest —
"Sign in with Email" only where Pollar login is what actually happens; wallet signature steps say
"Sign with your wallet".

## Motion

One orchestrated moment per screen at most. Prefers-reduced-motion disables transitions and the
number ticker's interpolation.

## Verification

`apps/web/scripts/shot.mjs` screenshots a route at 390×844 and 1280×800 into `.tmp/shots/`.
`/design` renders every primitive in light and dark so the tokens can be eyeballed in one place.

The recap OG card embeds Oswald 400/700 from `apps/web/public/brand/oswald-*.woff` (SIL Open Font
License, see `OFL-Oswald.txt` beside it) because Satori does not resolve `next/font`. If those files
are missing the card still renders, in the system sans face.
