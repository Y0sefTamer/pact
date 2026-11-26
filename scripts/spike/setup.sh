#!/usr/bin/env bash
# Batch 0 devnet setup for the Pollar spike.
#
# Creates (if needed) a 6-decimal mock USDC mint, derives the Pact PDA + vault
# token account from the frozen seeds, creates the PDA-owned vault ATA, and
# writes the public addresses into apps/web/.env.local.
#
# Never prints or copies the keypair. Reads its path from $SOLANA_KEYPAIR.
#
# usage:
#   SOLANA_KEYPAIR=/path/to/keypair.json SOLANA_RPC_URL=https://... ./scripts/spike/setup.sh [MINT]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROGRAM_ID="$(solana-keygen pubkey "$ROOT/target/deploy/pact-keypair.json")"
KEYPAIR="${SOLANA_KEYPAIR:?set SOLANA_KEYPAIR to a funded devnet keypair path}"
RPC="${SOLANA_RPC_URL:?set SOLANA_RPC_URL to your devnet RPC}"
MINT="${1:-${SPIKE_MINT:-}}"
PACT_ID="${PACT_ID:-1}"

CREATOR="$(solana-keygen pubkey "$KEYPAIR")"
echo "program          $PROGRAM_ID"
echo "creator          $CREATOR"
echo "rpc              $RPC"

if [[ -z "$MINT" ]]; then
  echo "creating 6-decimal mock USDC mint…"
  OUT="$(spl-token create-token --decimals 6 --mint-authority "$CREATOR" --url "$RPC" --keypair "$KEYPAIR")"
  MINT="$(printf '%s\n' "$OUT" | sed -n 's/^Creating token \([1-9A-HJ-NP-Za-km-z]\{32,44\}\).*/\1/p' | head -n1)"
  if [[ -z "$MINT" ]]; then
    echo "could not parse mint from spl-token output:" >&2
    echo "$OUT" >&2
    exit 1
  fi
fi
echo "mint             $MINT"

DERIVED="$(node "$ROOT/scripts/spike/derive.mjs" "$PROGRAM_ID" "$CREATOR" "$PACT_ID" "$MINT")"
PACT_PDA="$(node -e "console.log(JSON.parse(process.argv[1]).pactPda)" "$DERIVED")"
VAULT="$(node -e "console.log(JSON.parse(process.argv[1]).vault)" "$DERIVED")"
echo "pact pda         $PACT_PDA"
echo "vault token acct $VAULT"

echo "creating vault ATA owned by the Pact PDA (idempotent)…"
spl-token create-account "$MINT" --owner "$PACT_PDA" --url "$RPC" --keypair "$KEYPAIR" >/dev/null 2>&1 || true

ENV_FILE="$ROOT/apps/web/.env.local"
touch "$ENV_FILE"
set_env() {
  local key="$1" value="$2"
  if grep -q "^${key}=" "$ENV_FILE"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}
set_env NEXT_PUBLIC_SOLANA_RPC_URL "$RPC"
set_env NEXT_PUBLIC_SPIKE_PROGRAM_ID "$PROGRAM_ID"
set_env NEXT_PUBLIC_SPIKE_PACT "$PACT_PDA"
set_env NEXT_PUBLIC_SPIKE_VAULT "$VAULT"
set_env NEXT_PUBLIC_SPIKE_MINT "$MINT"

echo
echo "wrote public addresses to apps/web/.env.local"
echo "vault balance:"
spl-token balance "$VAULT" --url "$RPC" || true
