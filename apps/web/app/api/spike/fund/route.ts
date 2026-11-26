import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";

const run = promisify(execFile);

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Throwaway Batch 0 helper: mint mock USDC to the Pollar wallet so the transfer
 * probe has something to move. Devnet only, behind an explicit flag.
 *
 * Signing comes from the Solana CLI config (SOLANA_CONFIG, or the default
 * ~/.config/solana/cli/config.yml) — the keypair is never read here.
 */
export async function POST(request: Request) {
  if (process.env.SPIKE_ENABLE_FUND !== "1") {
    return NextResponse.json({ ok: false, error: "funding disabled (set SPIKE_ENABLE_FUND=1)" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as { address?: string } | null;
  const address = body?.address?.trim() ?? "";

  if (!ADDRESS_RE.test(address)) {
    return NextResponse.json({ ok: false, error: "invalid wallet address" }, { status: 400 });
  }

  const mint = process.env.NEXT_PUBLIC_SPIKE_MINT;
  const rpc = process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  const repoRoot = process.env.PACT_ROOT;
  const splTokenBin = process.env.SPL_TOKEN_BIN ?? "spl-token";
  const configArgs = process.env.SOLANA_CONFIG ? ["-C", process.env.SOLANA_CONFIG] : [];
  const feePayer = process.env.SOLANA_KEYPAIR_PATH ?? `${process.env.HOME}/.config/solana/id.json`;

  if (!mint || !rpc || !repoRoot) {
    return NextResponse.json(
      { ok: false, error: "server env missing", detail: "NEXT_PUBLIC_SPIKE_MINT / NEXT_PUBLIC_SOLANA_RPC_URL / PACT_ROOT" },
      { status: 500 },
    );
  }

  try {
    // Idempotent: fails harmlessly when the wallet already has the token account.
    await run(
      splTokenBin,
      [...configArgs, "create-account", mint, "--owner", address, "--fee-payer", feePayer, "--url", rpc],
      { timeout: 120_000 },
    ).catch(() => undefined);

    const { stdout: ataOut } = await run("node", [path.join(repoRoot, "scripts/spike/ata.mjs"), address, mint], {
      timeout: 30_000,
    });
    const ata = ataOut.trim();

    await run(
      splTokenBin,
      [...configArgs, "mint", mint, "10", ata, "--fee-payer", feePayer, "--url", rpc],
      { timeout: 120_000 },
    );

    return NextResponse.json({ ok: true, ata });
  } catch (error) {
    const err = error as { stderr?: string; message?: string; stdout?: string };
    return NextResponse.json(
      { ok: false, error: "spl-token failed", detail: (err.stderr || err.message || "").slice(-800) },
      { status: 502 },
    );
  }
}
