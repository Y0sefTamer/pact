import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextResponse } from "next/server";

const run = promisify(execFile);

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Throwaway Batch 0 helper: mint mock USDC to the Pollar wallet so the transfer
 * probe has something to move. Devnet only, behind an explicit flag.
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
  const keypair = process.env.SOLANA_KEYPAIR_PATH;
  const splTokenBin = process.env.SPL_TOKEN_BIN ?? "spl-token";

  if (!mint || !rpc || !keypair) {
    return NextResponse.json(
      { ok: false, error: "server env missing", detail: "NEXT_PUBLIC_SPIKE_MINT / NEXT_PUBLIC_SOLANA_RPC_URL / SOLANA_KEYPAIR_PATH" },
      { status: 500 },
    );
  }

  const common = ["--url", rpc, "--keypair", keypair];

  try {
    await run(splTokenBin, ["create-account", mint, "--owner", address, ...common], { timeout: 120_000 });

    const ataRun = await run(
      splTokenBin,
      ["address", "--owner", address, "--token", mint, ...common],
      { timeout: 60_000 },
    );
    const ata = ataRun.stdout.trim();

    await run(splTokenBin, ["mint", mint, "10", ata, ...common], { timeout: 120_000 });

    return NextResponse.json({ ok: true, ata });
  } catch (error) {
    const err = error as { stderr?: string; message?: string; stdout?: string };
    return NextResponse.json(
      { ok: false, error: "spl-token failed", detail: (err.stderr || err.message || "").slice(-800) },
      { status: 502 },
    );
  }
}
