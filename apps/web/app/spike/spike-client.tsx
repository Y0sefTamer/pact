"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PollarProvider, usePollar } from "@pollar/react";

const PROGRAM_ID = process.env.NEXT_PUBLIC_SPIKE_PROGRAM_ID ?? "";
const VAULT = process.env.NEXT_PUBLIC_SPIKE_VAULT ?? "";
const PACT_PDA = process.env.NEXT_PUBLIC_SPIKE_PACT ?? "";
const MINT = process.env.NEXT_PUBLIC_SPIKE_MINT ?? "";
const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const SEND_AMOUNT = "5000000"; // 5 USDC, 6 decimals

type LogLine = { at: string; text: string };

function stamp(): string {
  return new Date().toISOString().slice(11, 19);
}

export function SpikeClient() {
  const apiKey = process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY;

  if (!apiKey) {
    return (
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        Missing <code>NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY</code>. Add it to{" "}
        <code>apps/web/.env.local</code> and restart the dev server.
      </p>
    );
  }

  return (
    <PollarProvider client={{ apiKey }}>
      <Probe />
    </PollarProvider>
  );
}

function Probe() {
  const { isAuthenticated, verified, wallets, login, logout, sendPayment } = usePollar();
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState<null | "fund" | "send" | "verify">(null);
  const [lastSignature, setLastSignature] = useState<string | null>(null);

  const addLog = useCallback((text: string) => {
    setLog((prev) => [...prev, { at: stamp(), text }]);
    void fetch("/api/spike/log", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    }).catch(() => undefined);
  }, []);

  const solanaAddress = useMemo(
    () => wallets.find((w) => w.chain === "SOLANA")?.address ?? null,
    [wallets],
  );

  useEffect(() => {
    const onError = (event: ErrorEvent) => addLog(`window error: ${event.message}`);
    const onRejection = (event: PromiseRejectionEvent) =>
      addLog(`unhandled rejection: ${String(event.reason)}`);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [addLog]);

  async function handleLogin() {
    addLog("login() called — provider google");
    try {
      login({ provider: "google" });
    } catch (err) {
      addLog(`login threw: ${(err as Error).message}`);
    }
  }

  async function handleFund() {
    if (!solanaAddress) return;
    setBusy("fund");
    addLog(`minting 10 test USDC to ${solanaAddress}`);
    try {
      const res = await fetch("/api/spike/fund", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: solanaAddress }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; detail?: string; ata?: string };
      if (!res.ok || !json.ok) {
        addLog(`fund failed: ${json.error ?? res.status} ${json.detail ?? ""}`.trim());
      } else {
        addLog(`funded 10 USDC at ${json.ata}`);
      }
    } catch (err) {
      addLog(`fund threw: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  async function handleSend() {
    if (!solanaAddress) return;
    setBusy("send");

    if (!PACT_PDA || !MINT || !VAULT) {
      addLog("send blocked: NEXT_PUBLIC_SPIKE_PACT / NEXT_PUBLIC_SPIKE_MINT / NEXT_PUBLIC_SPIKE_VAULT not set");
      setBusy(null);
      return;
    }

    // Pollar's `destination` is the wallet owner; it derives and creates that
    // owner's ATA. Passing the Pact PDA makes the destination token account the
    // vault ATA we derived from the frozen seeds.
    addLog(`sendPayment SOLANA ${SEND_AMOUNT} base units of ${MINT} → PDA owner ${PACT_PDA} (vault ATA ${VAULT})`);
    try {
      const outcome = await sendPayment({
        chain: "SOLANA",
        destination: PACT_PDA,
        amount: SEND_AMOUNT,
        mint: MINT,
      });
      addLog(`sendPayment status=${outcome.status}`);
      if (outcome.status === "success" || outcome.status === "pending") {
        setLastSignature(outcome.hash);
        addLog(`signature ${outcome.hash}`);
      } else if (outcome.status === "cosign_pending") {
        addLog(`cosign required: request ${outcome.request.id}`);
      } else {
        addLog(
          `error code=${outcome.code ?? "?"} resultCode=${outcome.resultCode ?? "?"} message=${outcome.message ?? outcome.details ?? "?"}`,
        );
      }
    } catch (err) {
      addLog(`sendPayment threw: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  async function handleVerify() {
    if (!solanaAddress) return;
    setBusy("verify");
    addLog(`asking our backend to verify Pollar session for ${solanaAddress}`);
    try {
      const res = await fetch("/api/spike/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: solanaAddress }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      addLog(`verify HTTP ${res.status}: ${JSON.stringify(json)}`);
    } catch (err) {
      addLog(`verify threw: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-zinc-900">1 · Login</h2>
        {!isAuthenticated ? (
          <button
            type="button"
            onClick={handleLogin}
            className="mt-3 w-full rounded-xl bg-zinc-900 px-4 py-3 text-sm font-medium text-white"
          >
            Continue with Google
          </button>
        ) : (
          <div className="mt-3 flex flex-col gap-2 text-sm">
            <p className="text-zinc-600">
              Session {verified ? "verified by Pollar" : "not verified yet"}.
            </p>
            <p className="break-all rounded-lg bg-zinc-100 p-3 font-mono text-xs text-zinc-900">
              Solana wallet: {solanaAddress ?? "none — is Solana enabled on the Pollar app?"}
            </p>
            <button type="button" onClick={logout} className="self-start text-xs text-zinc-500 underline">
              Sign out
            </button>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-zinc-900">2 · Fund the Pollar wallet</h2>
        <p className="mt-1 text-xs text-zinc-600">
          Test-only: the devnet keypair mints 10 mock USDC to the Pollar Solana wallet.
        </p>
        <button
          type="button"
          disabled={!solanaAddress || busy !== null}
          onClick={handleFund}
          className="mt-3 w-full rounded-xl border border-zinc-300 px-4 py-3 text-sm font-medium text-zinc-900 disabled:opacity-40"
        >
          {busy === "fund" ? "Minting…" : "Mint 10 test USDC to me"}
        </button>
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-zinc-900">3 · Sponsored transfer into the PDA vault</h2>
        <p className="mt-1 text-xs text-zinc-600">
          5 USDC to the Pact PDA <span className="break-all font-mono">{PACT_PDA || "(unset)"}</span> → vault ATA{" "}
          <span className="break-all font-mono">{VAULT || "(unset)"}</span>
        </p>
        <button
          type="button"
          disabled={!solanaAddress || busy !== null}
          onClick={handleSend}
          className="mt-3 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy === "send" ? "Confirming…" : "Send 5 USDC to the Pact vault"}
        </button>
        {lastSignature ? (
          <a
            className="mt-3 block break-all text-xs text-emerald-700 underline"
            href={`https://explorer.solana.com/tx/${lastSignature}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
          >
            {lastSignature}
          </a>
        ) : null}
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-zinc-900">4 · Backend session check</h2>
        <p className="mt-1 text-xs text-zinc-600">
          Our Next route uses the Pollar secret key to ask the Server API whether this wallet belongs to
          our app&apos;s users.
        </p>
        <button
          type="button"
          disabled={!solanaAddress || busy !== null}
          onClick={handleVerify}
          className="mt-3 w-full rounded-xl border border-zinc-300 px-4 py-3 text-sm font-medium text-zinc-900 disabled:opacity-40"
        >
          {busy === "verify" ? "Checking…" : "Verify session on the backend"}
        </button>
      </section>

      <section className="rounded-2xl bg-zinc-950 p-4">
        <h2 className="text-xs font-semibold tracking-wide text-zinc-400 uppercase">Probe log</h2>
        <pre className="mt-2 max-h-64 overflow-auto text-[11px] leading-5 whitespace-pre-wrap text-emerald-300">
{log.length === 0 ? "waiting…" : log.map((l) => `${l.at}  ${l.text}`).join("\n")}
        </pre>
      </section>

      <p className="text-[11px] text-zinc-500">
        RPC {RPC_URL} · program {PROGRAM_ID || "unset"} · mint {MINT || "unset"}
      </p>
    </div>
  );
}
