# apps/web — the Pact app

Next.js 16 App Router + TypeScript + Tailwind v4. Product, setup, deployment
addresses, the Pollar boundary and the limitations all live in the root
[`README.md`](../../README.md); the brand spec is [`docs/brand.md`](../../docs/brand.md).

```bash
cp .env.example .env.local     # Pollar keys can stay placeholders for rung 3
pnpm dev                       # http://localhost:3000
```

Run it from the repo root (`pnpm dev`) so the workspace links resolve.

## Routes

| Route | What it is |
|---|---|
| `/` | Marketing landing. Static, no wallet. |
| `/new` | Template picker → `create_pact`. Demo Sprint only with `?demo=1`. |
| `/pact/[pact]` | Invite page, fund flow, dashboard, waiver voting, wall, rules. |
| `/recap/[pact]` | Shareable recap, plus `opengraph-image` rendered by `next/og`. |
| `/design` | Live reference for every primitive and every state, in light and dark. |

## Layout

```
app/(shell)          the signed-in shell: top bar, account chips, footer
app/(shell)/design   /design fixtures — dashboard, waiver, recap, account, drip
components/ui.tsx    every brand primitive (button, money, card, badge, bar)
components/          feature pieces: pact dashboard, pact wall, waiver, recap, leave early
lib/pact/            framework-free chain layer: actions, read, crank, format, errors
lib/social/          off-chain store hooks (names) for the client
scripts/             shot.mjs, brand-audit.mjs, browser-qa.mjs, console/overflow checks
```

Presentation rules that are easy to break by accident:

- crimson is the money/action colour, emerald is only positive interest or group
  approval, status is never colour-only;
- money always uses tabular figures, so a ticking value never shifts the layout;
- the brand mark and step boxes are sharp (0 px), cards and inputs are 12–20 px;
- literal hex values are allowed in exactly one file, the OG image
  (Satori does not resolve CSS variables).

## Checks

```bash
./node_modules/.bin/tsc --noEmit -p tsconfig.json
./node_modules/.bin/eslint app components lib
./node_modules/.bin/next build
node scripts/browser-qa.mjs                         # needs a dev server on :3000
node scripts/brand-audit.mjs /design /new /pact/<pact> /recap/<pact>
node scripts/shot.mjs /design /recap/<pact>         # writes .tmp/shots/*.png
```

The browser wallet status — what is automated and what still needs a human with
Phantom — is [`docs/qa-browser-wallet.md`](../../docs/qa-browser-wallet.md).
