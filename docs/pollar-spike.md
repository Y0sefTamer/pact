# Pollar spike — Batch 0 go/no-go gate

Status: **collected on 2026-11-26** against the testnet Pollar app "Pact"
(`pub_testnet_…`, network `testnet`, custody `INTERNAL`, chains `SOLANA`) and Solana devnet.

Devnet objects created for the spike (both public):

| Thing | Address |
|---|---|
| Program ID (placeholder, becomes `programs/pact` in Batch 1) | `jwTYtAaQweRVL3NQ7g8tNx28LEPTg2R7agXyPH2BBbw` |
| Mock USDC mint (6 decimals) | `6suGt6c5XNSEKFMCLDZsfzF3kYzPRKYkGXHpSF1P7EmJ` |
| Pact PDA (`["pact", creator, pact_id_le]`) | `DS5dyCnMH8mWDBdXMkjaRnkqMxYUxbAgK9BqSoxzjyXo` |
| Vault token account (`["vault", pact]`, owner = Pact PDA) | `8jG5mo28bqByubwbDRnTTAoL9VMXxhp5t4hZWcmBbE58` |
| Pollar embedded Solana wallet used in the probe | `66pLFEsfBdDqnoV18qJpajt1ENyeuK3PgvPj1jn9S6AN` |

---

## The four questions

### 1. Can the Pollar embedded Solana wallet sign one of our Anchor instructions, with a separate fee payer?

**No — not for arbitrary program instructions.** Two separate facts:

- **Separate fee payer works.** The sponsored transfer below was signed by two keys:
  `3Ge1hbRke3qr6zo5JhZALwGRUR1mVDUr185QavaFAHmF` (Pollar's GAS wallet, fee payer) and
  `66pLF…S6AN` (the user's embedded wallet). So "user signs, app pays" is real on Solana.
- **But the signature is only ever over a transfer.** The platform-managed Solana wallet has a single
  write path: `POST /v3/tx/build-sign-submit` (and `POST /v2/wallet/solana/transfer`), and the SDK
  types describe it as *"SOLANA takes an SPL/SOL transfer"*. `buildTx`/`signTransaction`/`submitTx`
  are Stellar-shaped, and `signSolanaTransaction()` exists only for **external** wallets the user
  brings through a Wallet Standard adapter. There is no "sign this instruction" / "sign this
  transaction" call for the embedded wallet, and no way to inject our program ID, accounts or
  instruction data into the transfer builder.

**Verdict:** the embedded wallet cannot sign our 11 instructions. Batch 1+ program calls must be
signed by a Wallet Standard wallet (Phantom/Solflare). Pollar stays for onboarding, funding and
transfers. That is **fallback rung 3** in `AGENTS.md` 4.6.

#### Q1 re-test — 2026-11-28

Goal: check whether the 2026-11-26 conclusion is stale, now that the app ships a Pollar provider.
Re-checked the installed `@pollar/core` / `@pollar/react` **0.12.0** (latest stable on npm) and the
newest prerelease **0.12.1-rc.31**, plus one live SDK call.

**Answer: unchanged. The internal-custody Solana wallet still cannot sign an arbitrary transaction.**

Every Solana method on `PollarClient` and what it accepts:

| Method | Input | Works for internal custody? |
|---|---|---|
| `sendPayment({chain:"SOLANA", destination, amount, mint?})` | Fixed payment fields | Yes, **payment only** (Q2) |
| `buildAndSignAndSubmitTx(operation, params)` / `runTx` | `{chain:"SOLANA", operation:"payment", params:{destination, amount, mint?}}` | Yes, **`operation` is the constant `"payment"`** in the typed schema |
| `buildTx(operation, params)` | Same payment body | No — Solana branch is external-wallet only |
| `submitTx(signedXdr)` / `signTx(unsignedXdr)` / `signAndSubmitTx(unsignedXdr)` | **Stellar XDR**, not a Solana transaction | No — Stellar-shaped |
| `signSolanaTransaction(base64)` | A serialized Solana transaction | **No — external Wallet Standard wallets only** |
| `signRampLeg`, `cosign`, `submitRequirementForm`, … | Ramp / Turnkey / KYC | No |

The `/tx/sign` endpoint (the one place custody signs server-side, unattended) takes `unsignedXdr` —
Stellar only. There is no Solana equivalent: the only Solana write bodies in the API are
`operation:"payment"` (`/tx/build-sign-submit`, `/tx/build`) and `/wallet/solana/transfer`
(`to`, `amount`, `mint`). None of them accepts instruction data, a program ID, an account list or a
serialized transaction, so `create_pact` / `join_pact` / `early_exit` / `request_waiver` /
`vote_waiver` cannot be expressed.

**Live probe.** A real non-payment transaction (one Memo-program instruction, base64 wire, 248
chars, built with `@solana/kit`) handed to the shipped SDK:

```
session wallet type: none (not signed in)
signing-ish methods: … buildAndSignAndSubmitTx, buildTx, sendPayment,
                      signAndSubmitTx, signSolanaTransaction, signTx, submitTx
Q1 RETEST RESULT: THROW
message: "Wallet \"none\" cannot sign a Solana transaction."
```

That throw comes from `signSolanaTransaction()`, before any network call:
`if (!adapter?.signSolanaTransaction) throw …`. `_walletAdapter` is assigned only for
`session.wallet.type === "external"` adapters, so an internal-custody session takes the same branch
and the same message. The API itself is reachable (unauthenticated
`POST /v3/tx/build-sign-submit` → `401 API_KEY_NOT_FOUND`, i.e. auth is checked before the body).

**What this re-test could not do:** sign in as an internal-custody user. Login is Google OAuth or an
emailed one-time code (`POST /v3/auth/email` returns no dev code), and neither is available in this
non-interactive environment, so the `join_pact` attempt was **not** run. Everything above is either
read from the shipped OpenAPI types or executed against the shipped SDK; the remaining gap is only a
live confirmation on a real internal session.

### 2. Can a sponsored transfer target a PDA token account, with our mint enabled in the Pollar app?

**Yes — with one important semantic.** `sendPayment({ chain: 'SOLANA', destination })` treats
`destination` as the **wallet owner**, not as the token account. Pollar derives that owner's ATA and
adds a `CreateIdempotent` for it, paid by the GAS wallet.

- First attempt passed the vault ATA address itself → Pollar created an ATA *owned by the ATA address*
  (`2WYHyqF5QSBgbJxMkyxVsscqWVebsm3yTUzZj4mvCmDd`, 5 USDC stuck there — devnet junk, ignore).
- Second attempt passed the **Pact PDA** `DS5dy…jyXo` → Pollar derived `8jG5…bE58`, the ATA we had
  already created for the PDA, and transferred into it.

Result: vault ATA balance `5` (5 USDC), transaction
`5x6U19ttHnCkL8PNz1x8YdgozCAG49vexio3qFWuprJxntZY8dAWgM1TezhiSbmgpgDir8uVQ34aNGJYkZpcUno8`.
Our custom 6-decimal mint had to be added to the Pollar app (Tokens) with token-transfer sponsorship
on. So: **sponsored transfer into a PDA-owned token account works, if the UI passes the PDA.**

### 3. Does the ramp run on devnet/testnet, or is it sandbox-only?

**Not usable on the testnet key.** `GET /v3/ramps/routes?direction=ONRAMP` and `OFFRAMP` answer
`200 SDK_RAMPS_ROUTES` with `{"routes": []}` for the testnet app — the API is live but there are no
configured corridors/providers, so no quote or order can be created. Fiat ramps are a **live-app +
provider/KYC** feature (the only testnet sandbox documented is a Stellar SEP-24 anchor for
ARS/PEN/COP). For the hackathon demo we mint test USDC directly; the demo says the ramp is not
available on devnet.

### 4. Can the backend verify a Pollar session?

**Partly — enough for our threat model, but not "verify this session token".**

- Client sessions are **DPoP-bound** (`/auth/session/resume` needs the browser's device key), so a
  server cannot introspect the browser's live session; there is no server-side session endpoint.
- With the **secret key** the backend can confirm identity ownership: `GET /v3/users` (paginated,
  `limit=200`) returns each user's wallets, and matching `{ network: "SOLANA", public_key }` proves
  the wallet belongs to a user of *our* app. Verified live: the probe's wallet resolves to user
  `cmwxt6o6x00260hp5bazsymnm`, `verified: true`.
- The `q=` search filter does **not** match Solana addresses, so verification is a paginated scan
  (fine for a hackathon, not for scale).

**Verdict:** treat wallet ownership verification as an authorization input only; anything sensitive
must still be authorized by an on-chain signature or a signed message.

---

## External wallet fee sponsorship

Checked 2026-11-28, after the Pollar team said an external wallet (Phantom/Solflare/Backpack)
"can sign any transaction, and the app can still sponsor the fee". Both halves are true, but not of
the same transaction: `signSolanaTransaction` signs *any* serialized transaction **locally**, while
Pollar's sponsor signature is only added to a transaction **Pollar itself built**. Verified against
`@pollar/core` 0.12.0 (latest stable) and 0.12.1-rc.31.

| Endpoint / method | Input it accepts | Can it carry one of our instructions? |
|---|---|---|
| `POST /tx/build` (SOLANA) | `{chain:"SOLANA", operation:"payment", params:{destination, amount, mint?}, idempotencyKey}` | No — `operation` is the constant `"payment"` |
| `POST /tx/build-sign-submit` (SOLANA) | same payment body | No |
| `POST /tx/submit` (SOLANA) | `{chain:"SOLANA", signedTransaction, idempotencyKey}` | No — it is documented as "the transaction `/v2/tx/build` returned, signed by the external wallet, with the build's `idempotencyKey`; custody adds the sponsor signature when the token is sponsored" |
| `POST /wallet/solana/transfer` | `{to, amount, mint?}` | No |
| `POST /swap/build` (SOLANA) | quote + provider; server builds the unsigned v0 tx, "when `sponsored`, the app's GAS wallet pays the fee and signs last, at submit" | No — the server builds its own transaction |
| `POST /cards/funding` (SOLANA) | server-built `pendingSignature.solana` | No |
| adapter `signSolanaTransaction(Uint8Array, chain?)` | any serialized transaction | Signs locally only — returns bytes, never submits, never pays |
| Stellar sponsor surface (`/tx/sign`, `/wallet/assets/trustline/build`, `/wallet/account/create/build`, `/wallet/signer/build`) | XDR / `change_trust` / `create_account` | Stellar only |

**No request schema in either version accepts a fee payer, a sponsor flag or a co-sign request**:
`sponsored` and `feePayer` appear only in *responses* (the external build returns `feePayer` and
`sponsored` because the server chose the fee payer while building). There is no endpoint that adds a
sponsor signature to a transaction the caller composed.

**Consequence for Pact:** the five member-signed instructions stay signed by a Wallet Standard wallet
and **paid for by the member's own wallet**. The fix for a fresh, zero-SOL Phantom is not sponsorship
but a small drip: `POST /api/drip` sends 0.05 devnet SOL from the server wallet (once per wallet,
5 per IP per hour, 100 per day, devnet-only, refused while the server wallet holds under 1 SOL).
The honest unlock for Pollar-embedded signing is a **Solana allowlist of program IDs and
instructions** on their side — until that exists, rung 3 stands.

---

## Fallback rung in use (AGENTS.md 4.6)

**Rung 3.**

> Pollar's embedded Solana wallet cannot sign our program instructions. Program calls
> (`join_pact`, `early_exit`, `request_waiver`, `vote_waiver`) are signed with a Wallet Standard
> wallet (Phantom/Solflare); Pollar keeps onboarding, wallet creation, test-USDC funding and the
> sponsored transfer into the member inbox.

Consequences for later batches:

- Batch 6 must ship both connectors: Pollar (PollarProvider) for onboarding/funding and a Wallet
  Standard adapter for program calls. Members who join with Phantom also need a Solana fee payer;
  devnet SOL drip or the backend relayer is not required because Phantom pays its own devnet fees.
- The per-member inbox pattern (4.5) is unchanged: Pollar transfers into the member inbox ATA (pass
  the **Member PDA** as `destination`), the app then calls `reconcile_deposit`.
- Q4's wallet verification can back the "is this wallet a member of my app" check in API routes; it
  is not authentication proof on its own.

---

## Evidence (server log, 2026-11-26)

```
[spike] login() called — provider google
[spike] minting 10 test USDC to 66pLFEsfBdDqnoV18qJpajt1ENyeuK3PgvPj1jn9S6AN
[spike] funded 10 USDC at GNq2PbDU2aX2EY3HRYHpnRBUUgNWq8JDjE81HWvQfYii
[spike] sendPayment SOLANA 5000000 base units of 6suGt6c5XNSEKFMCLDZsfzF3kYzPRKYkGXHpSF1P7EmJ
        → PDA owner DS5dyCnMH8mWDBdXMkjaRnkqMxYUxbAgK9BqSoxzjyXo
        (vault ATA 8jG5mo28bqByubwbDRnTTAoL9VMXxhp5t4hZWcmBbE58)
[spike] sendPayment status=success
[spike] signature 5x6U19ttHnCkL8PNz1x8YdgozCAG49vexio3qFWuprJxntZY8dAWgM1TezhiSbmgpgDir8uVQ34aNGJYkZpcUno8
[spike] asking our backend to verify Pollar session for 66pLFEsfBdDqnoV18qJpajt1ENyeuK3PgvPj1jn9S6AN
[spike] verify HTTP 200: {"ok":true,"verified":true,"userId":"cmwxt6o6x00260hp5bazsymnm","method":"server-api user wallet lookup"}
```

On-chain confirmation:

```
$ spl-token balance --address 8jG5mo28bqByubwbDRnTTAoL9VMXxhp5t4hZWcmBbE58
5
$ solana confirm -v 5x6U19tt…
  Signature 0: 3Ge1hbRke3qr6zo5JhZALwGRUR1mVDUr185QavaFAHmF   (GAS wallet, fee payer)
  Signature 1: 66pLFEsfBdDqnoV18qJpajt1ENyeuK3PgvPj1jn9S6AN   (embedded user wallet)
  postTokenBalances: mint 6suGt…, owner DS5dy… (Pact PDA), account 8jG5…, amount 5
```

## What this spike does NOT prove

- It does not prove an Anchor instruction can be sponsored — because the embedded wallet has no path
  to sign one at all (Q1), and no program exists yet.
- The transfer is a plain SPL `transfer_checked` built by Pollar; our program's CPI transfers are
  unrelated and still need LiteSVM proof (Batches 2–4).
- Ramps were only probed at the routes level (Q3); no KYC or order flow was exercised.

## Throwaway code

`apps/web/app/spike/`, `apps/web/app/api/spike/*`, `scripts/spike/*` and the `NEXT_PUBLIC_SPIKE_*`
env vars are Batch 0 probe scaffolding. They are deleted when Batch 6 replaces the page with the real
flow; the addresses above stay recorded for Batch 5 seeding.
