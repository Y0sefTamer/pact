"use client";

import Link from "next/link";
import { useState } from "react";
import type { Address, TransactionSigner } from "@solana/kit";
import { usePollar } from "@pollar/react";
import { useWallet } from "@/lib/solana/wallet";
import { usePact } from "@/lib/pact/use-pact";
import { useHydrated, useNow } from "@/lib/use-clock";
import {
  claimMatured,
  depositToInbox,
  earlyExit,
  joinPact,
  reconcileDeposit,
  requestWaiver,
  topUpReserve,
  voteWaiver,
} from "@/lib/pact/actions";
import { humanizeError } from "@/lib/pact/errors";
import { formatDate, formatUsdc, percent, plural } from "@/lib/pact/format";
import { WAIVER_REASONS, reasonLabel } from "@/lib/pact/reasons";
import { templateById } from "@/lib/pact/templates";
import { memberPdaFor, type Rpc } from "@/lib/pact/read";
import { RulesCard } from "@/components/rules-card";
import { PactWall } from "@/components/pact-wall";
import { Countdown } from "@/components/countdown";
import { Button, Card, Empty, ProgressBar, SectionTitle, Stat, StatusBadge, TxState, type TxStatus } from "@/components/ui";

const OPEN = 0;
const ACTIVE = 1;
const MATURED = 2;
const JOINED = 0;
const FUNDED = 1;
const EXITED = 2;
const WAIVED = 3;
const CLAIMED = 4;

export function PactScreen({ address }: { address: string }) {
  const { address: wallet, signer } = useWallet();
  const { rpc, snapshot, loading, error, refresh } = usePact(address, wallet);
  const [status, setStatus] = useState<TxStatus>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const now = useNow();

  async function run(label: string, pending: string, action: () => Promise<unknown>, success: string) {
    setBusy(label);
    setStatus({ kind: "pending", message: pending });
    try {
      await action();
      setStatus({ kind: "success", message: success });
      await refresh();
    } catch (cause) {
      setStatus({ kind: "error", message: humanizeError(cause) });
    } finally {
      setBusy(null);
    }
  }

  if (loading && !snapshot) {
    return (
      <div className="mt-10 animate-pulse space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 rounded-2xl bg-hairline" />
        ))}
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="mt-10 space-y-3">
        <Empty>{error ?? "We couldn't find that pact."}</Empty>
        <Link href="/" className="block text-center text-sm font-medium text-muted underline">
          Back home
        </Link>
      </div>
    );
  }

  const { pact, myMember, waivers } = snapshot;
  const template = templateById(pact.template);
  const ctx = signer ? { rpc, signer } : null;
  const secondsToStart = pact.startTs - (now ?? pact.startTs);
  const phase = pact.status === MATURED ? "Matured" : pact.status === ACTIVE ? "Running" : secondsToStart > 0 ? "Joining" : "Starting";
  const startProgress = pact.minMembers > 0 ? Math.round((pact.fundedCount / pact.minMembers) * 100) : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="display text-[26px] text-ink">
            {template.emoji} {template.name}
          </h1>
          <p className="mt-2 text-sm text-body-soft">
            {formatUsdc(pact.minDeposit)} each · {plural(pact.memberCount, "member")} of {pact.maxMembers}
          </p>
        </div>
        <StatusBadge>{phase}</StatusBadge>
      </div>

      {pact.status === OPEN ? (
        <Card>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-body-soft">Starts in</span>
            <Countdown to={pact.startTs} className="figure text-2xl text-ink" />
          </div>
          <div className="mt-4">
            <ProgressBar percent={startProgress} label="Deposits in" />
            <div className="mt-2 flex items-baseline justify-between gap-3 text-xs">
              <span className="text-muted">Deposits in</span>
              <span className="font-semibold text-ink">
                {pact.fundedCount}/{pact.minMembers} needed to start
              </span>
            </div>
          </div>
        </Card>
      ) : (
        <Card>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-body-soft">{pact.status === MATURED ? "Finished" : "Ends in"}</span>
            {pact.status === MATURED ? (
              <span className="figure text-2xl text-ink">{formatDate(pact.termEnd)}</span>
            ) : (
              <Countdown to={pact.termEnd} className="figure text-2xl text-ink" />
            )}
          </div>
        </Card>
      )}

      {!wallet ? (
        <p className="rounded-xl border border-hairline bg-white px-4 py-3 text-sm font-medium text-body">
          Sign in to join, add money, or vote.
        </p>
      ) : null}

      {wallet && !myMember && pact.status === OPEN ? (
        <Card>
          <SectionTitle hint={`${pact.fundedCount}/${pact.maxMembers} in`}>Join this pact</SectionTitle>
          <p className="text-sm leading-relaxed text-body-soft">
            You&apos;ll deposit {formatUsdc(pact.minDeposit)}. You can add the money right after joining.
          </p>
          <div className="mt-4">
            <Button
              onClick={() =>
                ctx &&
                run(
                  "join",
                  "Confirming your spot…",
                  () => joinPact(ctx, pact.address, pact.mint),
                  "You're in. Now deposit your money.",
                )
              }
              loading={busy === "join"}
              disabled={!ctx || busy !== null}
            >
              Join for {formatUsdc(pact.minDeposit)}
            </Button>
          </div>
        </Card>
      ) : null}

      {myMember && myMember.status === JOINED && pact.status === OPEN ? (
        <FundCard
          pact={pact.address}
          mint={pact.mint}
          wallet={wallet!}
          due={pact.minDeposit - myMember.principal}
          busy={busy}
          ctx={ctx}
          refresh={refresh}
          run={run}
          setStatus={setStatus}
        />
      ) : null}

      {myMember && myMember.status === FUNDED ? (
        <Dashboard
          pact={pact}
          myMember={myMember}
          waivers={waivers}
          wallet={wallet!}
          busy={busy}
          ctx={ctx}
          run={run}
        />
      ) : null}

      {myMember && myMember.status === EXITED ? <Empty>You left this pact. Your money is back in your wallet.</Empty> : null}
      {myMember && myMember.status === WAIVED ? <Empty>The group let you out with your interest. Take care.</Empty> : null}
      {myMember && myMember.status === CLAIMED ? <Empty>All settled — your payout is in your wallet.</Empty> : null}

      <MembersCard pact={pact.address} members={snapshot.members} viewer={wallet} open={pact.status === OPEN} />

      <Card>
        <SectionTitle hint="anyone can help">Back the group bonus</SectionTitle>
        <p className="text-sm leading-relaxed text-body-soft">
          Anyone can add a little extra to the group bonus. It is paid out when enough people finish.
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          loading={busy === "backer"}
          disabled={!ctx || busy !== null}
          onClick={() =>
            ctx &&
            run(
              "backer",
              "Sending your top-up…",
              () => topUpReserve(ctx, pact.address, pact.mint, 5_000_000n),
              "Thank you — the group bonus just got bigger.",
            )
          }
        >
          Add $5 to the group bonus
        </Button>
      </Card>

      <PactWall pact={address} from={wallet} names={{}} />

      <RulesCard
        template={pact.template}
        minDeposit={pact.minDeposit}
        startTs={pact.startTs}
        termEnd={pact.termEnd}
        completionBps={pact.completionBps}
      />

      <TxState status={status} />

      <p className="text-center text-xs text-muted-quiet">
        Pact {address.slice(0, 4)}…{address.slice(-4)} · devnet
      </p>
    </div>
  );
}

type Run = (label: string, pending: string, action: () => Promise<unknown>, success: string) => Promise<void>;
type Ctx = { rpc: Rpc; signer: TransactionSigner } | null;

function FundCard({
  pact,
  mint,
  wallet,
  due,
  busy,
  ctx,
  refresh,
  run,
  setStatus,
}: {
  pact: Address;
  mint: Address;
  wallet: string;
  due: bigint;
  busy: string | null;
  ctx: Ctx;
  refresh: () => Promise<void>;
  run: Run;
  setStatus: (status: TxStatus) => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const hydrated = useHydrated();
  const pollarEnabled = Boolean(process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY);

  async function faucet() {
    setNote(null);
    setStatus({ kind: "pending", message: "Sending test USDC to your wallet…" });
    try {
      const response = await fetch("/api/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: wallet, amount: String(Number(due) * 2) }),
      });
      const json = (await response.json()) as { ok?: boolean; error?: string; detail?: string };
      if (!response.ok || !json.ok) throw new Error(json.error ?? json.detail ?? "Faucet failed");
      setStatus({ kind: "success", message: "Test USDC is in your wallet." });
      setNote("Now tap “Deposit” below.");
    } catch (cause) {
      setStatus({ kind: "error", message: humanizeError(cause) });
    }
  }

  async function addMoney() {
    if (!ctx) return;
    await run(
      "fund",
      "Adding your money to the group safe…",
      () => depositToInbox(ctx, pact, wallet as Address, mint, due),
      "Your deposit is in. You're counted as funded.",
    );
    await refresh();
  }

  async function confirmPollarDeposit() {
    if (!ctx) return;
    await run(
      "confirm",
      "Checking your deposit…",
      () => reconcileDeposit(ctx, pact, wallet as Address, mint),
      "Deposit confirmed.",
    );
    await refresh();
  }

  return (
    <Card>
      <SectionTitle hint="needed to count you in">Deposit {formatUsdc(due)}</SectionTitle>
      <p className="text-sm leading-relaxed text-body-soft">
        Your money sits in a group safe that only the pact can move. You keep it even if you leave.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <Button onClick={() => void addMoney()} loading={busy === "fund"} disabled={!ctx || busy !== null}>
          Deposit {formatUsdc(due)}
        </Button>
        <Button variant="secondary" onClick={() => void faucet()} disabled={busy !== null}>
          Get test USDC
        </Button>
        {ctx ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void confirmPollarDeposit()}
            loading={busy === "confirm"}
            disabled={busy !== null}
          >
            I already sent it — confirm deposit
          </Button>
        ) : null}
        {hydrated && pollarEnabled ? <PollarPay pactAddress={pact} wallet={wallet} amount={due} onSent={refresh} /> : null}
      </div>
      {note ? <p className="mt-3 text-xs text-muted">{note}</p> : null}
    </Card>
  );
}

/** Pollar's sponsored transfer into the member's inbox (rung 3). */
function PollarPay({
  pactAddress,
  wallet,
  amount,
  onSent,
}: {
  pactAddress: Address;
  wallet: string;
  amount: bigint;
  onSent: () => Promise<void>;
}) {
  const { isAuthenticated, wallets, sendPayment } = usePollar();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const solana = wallets.find((entry) => entry.chain === "SOLANA");

  async function pay() {
    setBusy(true);
    setMessage(null);
    try {
      const memberPda = await memberPdaFor(pactAddress, wallet as Address);
      await sendPayment({ chain: "SOLANA", destination: memberPda, amount: amount.toString() });
      setMessage("Sent with Pollar. Tap “confirm deposit” above.");
      await onSent();
    } catch (cause) {
      setMessage(humanizeError(cause));
    } finally {
      setBusy(false);
    }
  }

  if (!isAuthenticated || !solana) return null;

  return (
    <div className="rounded-xl border border-hairline bg-alabaster p-3">
      <Button variant="secondary" size="sm" onClick={() => void pay()} loading={busy}>
        Pay with Pollar
      </Button>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Pollar sends {formatUsdc(amount)} from your Pollar wallet into this pact&apos;s deposit address.
      </p>
      {message ? <p className="mt-1 text-xs font-medium text-body">{message}</p> : null}
    </div>
  );
}

function Dashboard({
  pact,
  myMember,
  waivers,
  wallet,
  busy,
  ctx,
  run,
}: {
  pact: NonNullable<ReturnType<typeof usePact>["snapshot"]>["pact"];
  myMember: NonNullable<ReturnType<typeof usePact>["snapshot"]>["members"][number];
  waivers: NonNullable<ReturnType<typeof usePact>["snapshot"]>["waivers"];
  wallet: string;
  busy: string | null;
  ctx: Ctx;
  run: Run;
}) {
  const [confirmExit, setConfirmExit] = useState(false);
  const [showHardship, setShowHardship] = useState(false);
  const [reason, setReason] = useState(0);
  const [dismissed, setDismissed] = useState<string[]>([]);

  const keepIfStay = myMember.bonus + myMember.completionShare;
  const openWaivers = waivers.filter(
    (waiver) => !waiver.executed && !waiver.expired && waiver.owner !== wallet && !dismissed.includes(waiver.address),
  );
  const myWaiver = waivers.find((waiver) => waiver.owner === wallet);

  return (
    <div className="flex flex-col gap-4">
      {/* The vault moment: dark surface, the number that matters most. */}
      {pact.status === ACTIVE ? (
        <Card tone="dark">
          <div className="flex items-center gap-2">
            <span aria-hidden className="h-2 w-2 bg-crimson" />
            <p className="eyebrow text-[11px] text-muted-quiet">Your payout at the end</p>
          </div>
          <p className="figure mt-3 text-[40px] text-white">
            {formatUsdc(myMember.totalAtMaturity, { precise: true })}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-body-invert">
            {formatUsdc(myMember.principal)} deposit +{" "}
            <span className="font-semibold text-yield-bright">
              {formatUsdc(myMember.interest, { precise: true })} interest
            </span>{" "}
            + {formatUsdc(keepIfStay, { precise: true })} group bonus
          </p>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <Stat label="Your deposit" value={formatUsdc(myMember.principal)} />
        <Stat
          label="Interest so far"
          value={<span className="text-yield">{formatUsdc(myMember.interest, { precise: true })}</span>}
          sub="yours if you stay"
        />
        <Stat
          label="Group bonus if you finish"
          value={formatUsdc(keepIfStay, { precise: true })}
          sub={`${percent(pact.fundedCount, pact.startCount)}% on track`}
        />
        <Stat
          label={pact.status === MATURED ? "Ended" : "Your date"}
          value={<span className="text-[22px]">{formatDate(pact.termEnd)}</span>}
          sub={pact.status === MATURED ? "all settled" : "one date for everyone"}
        />
      </div>

      {pact.status === ACTIVE ? (
        <>
          {openWaivers.map((waiver) => (
            <WaiverCard
              key={waiver.address}
              waiver={waiver}
              busy={busy}
              onSupport={() =>
                ctx &&
                run(
                  "vote",
                  "Adding your support…",
                  () => voteWaiver(ctx, pact.address, waiver.owner, pact.mint),
                  "Thanks — the group has been told.",
                )
              }
              onNotNow={() => setDismissed((current) => [...current, waiver.address])}
            />
          ))}

          <Card>
            <SectionTitle>Your options</SectionTitle>
            {!confirmExit ? (
              <div className="flex flex-col gap-2">
                <Button variant="danger" onClick={() => setConfirmExit(true)} disabled={busy !== null}>
                  Leave this pact
                </Button>
                {myWaiver ? (
                  <p className="text-xs text-muted">
                    You asked for hardship relief ({reasonLabel(myWaiver.reason)}). Waiting on the group&apos;s vote.
                  </p>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setShowHardship((open) => !open)} disabled={busy !== null}>
                    I&apos;m going through something — ask the group
                  </Button>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-alert-line bg-alert-tint p-4">
                <p className="text-sm leading-relaxed text-crimson">
                  If you leave now you get <strong>{formatUsdc(myMember.principal)}</strong> back, and you lose{" "}
                  <strong>{formatUsdc(myMember.interest, { precise: true })}</strong> of interest. It goes to the
                  people who stayed.
                </p>
                <div className="mt-3 flex gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    loading={busy === "exit"}
                    onClick={() =>
                      ctx &&
                      run(
                        "exit",
                        "Transferring your deposit back…",
                        () => earlyExit(ctx, pact.address, pact.mint),
                        "You're out. Your money is back in your wallet.",
                      )
                    }
                  >
                    Leave anyway
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmExit(false)}>
                    Stay
                  </Button>
                </div>
              </div>
            )}

            {showHardship && !myWaiver ? (
              <div className="mt-3 rounded-xl border border-hairline bg-alabaster p-4">
                <label htmlFor="reason" className="text-sm font-semibold text-ink">
                  What&apos;s going on?
                </label>
                <select
                  id="reason"
                  value={reason}
                  onChange={(event) => setReason(Number(event.target.value))}
                  className="mt-2 w-full rounded-xl border border-hairline bg-white px-3 py-2 text-sm text-ink focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson"
                >
                  {WAIVER_REASONS.map((label, index) => (
                    <option key={label} value={index}>
                      {label}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  The group votes. If enough support you, you leave with your interest and the others share the cost.
                </p>
                <Button
                  size="sm"
                  className="mt-3"
                  loading={busy === "waiver"}
                  onClick={() =>
                    ctx &&
                    run(
                      "waiver",
                      "Asking the group…",
                      () => requestWaiver(ctx, pact.address, reason),
                      "Your request is with the group.",
                    )
                  }
                >
                  Ask the group
                </Button>
              </div>
            ) : null}
          </Card>
        </>
      ) : null}

      {pact.status === OPEN ? (
        <Card>
          <SectionTitle hint={`starts ${formatDate(pact.startTs)}`}>Before the start</SectionTitle>
          <p className="text-sm leading-relaxed text-body-soft">
            Changed your mind? Leave before the pact starts and you get every dollar back — no penalty.
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-3"
            loading={busy === "exit"}
            onClick={() =>
              ctx &&
              run(
                "exit",
                "Refunding your deposit…",
                () => earlyExit(ctx, pact.address, pact.mint),
                "You're out, and your money is back in your wallet.",
              )
            }
          >
            Leave and take back {formatUsdc(myMember.principal)}
          </Button>
        </Card>
      ) : null}

      {pact.status === MATURED ? (
        <Card tone="dark">
          <SectionTitle
            tone="dark"
            hint={pact.completionMet ? <span className="text-yield-bright">group bonus unlocked</span> : "no group bonus this time"}
          >
            The pact finished
          </SectionTitle>
          <p className="figure mt-1 text-[34px] text-white">
            {formatUsdc(myMember.totalAtMaturity, { precise: true })}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-body-invert">
            Your {formatUsdc(myMember.principal)} deposit back,{" "}
            {formatUsdc(myMember.interest, { precise: true })} interest and{" "}
            {formatUsdc(myMember.bonus + myMember.completionShare, { precise: true })} group bonus.
          </p>
          {myMember.status === FUNDED ? (
            <Button
              className="mt-4"
              loading={busy === "claim"}
              onClick={() =>
                ctx &&
                run(
                  "claim",
                  "Sending your payout…",
                  () => claimMatured(ctx, pact.address, wallet as Address, pact.mint),
                  "Paid. Your money is in your wallet.",
                )
              }
            >
              Collect {formatUsdc(myMember.totalAtMaturity, { precise: true })}
            </Button>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

function WaiverCard({
  waiver,
  busy,
  onSupport,
  onNotNow,
}: {
  waiver: NonNullable<ReturnType<typeof usePact>["snapshot"]>["waivers"][number];
  busy: string | null;
  onSupport: () => void;
  onNotNow: () => void;
}) {
  return (
    <Card tone="dark">
      <SectionTitle tone="dark" hint={`${waiver.quorumPercent}% needed`}>
        Hardship request
      </SectionTitle>
      <p className="text-sm leading-relaxed text-body-invert">
        A member asked to leave for <strong className="text-white">{reasonLabel(waiver.reason)}</strong>. They put in{" "}
        {formatUsdc(waiver.requesterPrincipal)} and would keep{" "}
        <strong className="text-white">{formatUsdc(waiver.requesterInterest, { precise: true })}</strong> of interest.
      </p>
      <div className="mt-3 rounded-xl border border-charcoal bg-charcoal p-3 text-sm leading-relaxed text-body-invert">
        Supporting costs you about{" "}
        <strong className="text-white">{formatUsdc(waiver.costToViewer, { precise: true })}</strong> of your group
        bonus. Every stayer shares that cost.
      </div>
      <div className="mt-4">
        <ProgressBar percent={waiver.progressPercent} tone="dark" label="Support so far" />
        <p className="mt-2 text-xs text-muted-quiet">
          {waiver.quorumPercent}% needed, {waiver.progressPercent}% so far
        </p>
      </div>
      <div className="mt-4 flex gap-2">
        <Button
          size="sm"
          variant="support"
          loading={busy === "vote"}
          onClick={onSupport}
          className="flex-1"
          disabled={busy !== null || waiver.votedByViewer}
        >
          {waiver.votedByViewer ? "You supported" : "Support"}
        </Button>
        <Button size="sm" variant="ghost-dark" onClick={onNotNow} disabled={busy !== null}>
          Not now
        </Button>
      </div>
    </Card>
  );
}

function MembersCard({
  pact,
  members,
  viewer,
  open,
}: {
  pact: Address;
  members: NonNullable<ReturnType<typeof usePact>["snapshot"]>["members"];
  viewer: string | null;
  open: boolean;
}) {
  const [status, setStatus] = useState<TxStatus>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function nudge(to: string) {
    if (!viewer) return;
    setBusy(to);
    setStatus({ kind: "pending", message: "Sending a friendly nudge…" });
    try {
      const response = await fetch(`/api/pacts/${pact}/nudge`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ from: viewer, to }),
      });
      const json = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !json.ok) throw new Error(json.error ?? "Could not nudge");
      setStatus({ kind: "success", message: "Nudge sent. No money talk, promise." });
    } catch (error) {
      setStatus({ kind: "error", message: humanizeError(error) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <SectionTitle hint={`${members.length} in`}>Who&apos;s in</SectionTitle>
      <ul className="divide-y divide-hairline">
        {members.map((member, index) => (
          <li key={member.address} className="flex items-center justify-between gap-3 py-3 text-sm">
            <span className="font-semibold text-ink">
              Member {index + 1}
              {member.owner === viewer ? <span className="font-normal text-muted"> (you)</span> : ""}
            </span>
            <span className="flex items-center gap-2 text-xs text-muted">
              {member.status === 0 ? "hasn't deposited yet" : member.status === 1 ? "deposited" : member.status === 2 ? "left" : member.status === 3 ? "waived" : "paid"}
              {open && member.status === 0 && member.owner !== viewer ? (
                <Button variant="ghost" size="sm" loading={busy === member.owner} onClick={() => void nudge(member.owner)}>
                  Nudge
                </Button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <TxState status={status} />
    </Card>
  );
}
