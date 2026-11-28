"use client";

import Link from "next/link";
import { useState } from "react";
import type { Address, TransactionSigner } from "@solana/kit";
import { usePollar } from "@pollar/react";
import { useWallet } from "@/lib/solana/wallet";
import { usePact } from "@/lib/pact/use-pact";
import { useHydrated, useNow } from "@/lib/use-clock";
import { useMemberNames } from "@/lib/social/use-names";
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
import { formatDate, formatUsdc } from "@/lib/pact/format";
import { WAIVER_REASONS, reasonLabel } from "@/lib/pact/reasons";
import { templateById } from "@/lib/pact/templates";
import { memberPdaFor, type Rpc } from "@/lib/pact/read";
import { RulesCard } from "@/components/rules-card";
import { FundSteps, PactHero, type InviteMember } from "@/components/pact-parts";
import { MembersList, PactBalanceCard } from "@/components/pact-dashboard";
import { LeaveEarlyConfirm } from "@/components/leave-early";
import { WalletGate } from "@/components/account";
import { SolDripCard } from "@/components/sol-drip";
import { PactWall } from "@/components/pact-wall";
import { Button, Card, Empty, Eyebrow, ProgressBar, SectionTitle, Stat, TxState, type TxStatus } from "@/components/ui";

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
  const names = useMemberNames(address);
  const now = useNow();
  const [nudgeStatus, setNudgeStatus] = useState<TxStatus>(null);
  const [nudging, setNudging] = useState<string | null>(null);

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

  /** Nudges are private and never optimistic: the server decides if one is allowed. */
  async function nudge(to: string) {
    if (!wallet) return;
    setNudging(to);
    setNudgeStatus({ kind: "pending", message: "Sending a friendly nudge…" });
    try {
      const response = await fetch(`/api/pacts/${address}/nudge`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ from: wallet, to }),
      });
      const json = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !json.ok) throw new Error(json.error ?? "Could not nudge");
      setNudgeStatus({ kind: "success", message: "Nudge sent. No money talk, promise." });
    } catch (error) {
      setNudgeStatus({ kind: "error", message: humanizeError(error) });
    } finally {
      setNudging(null);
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
  const joinWindowOpen = pact.status === OPEN && (now === null || now < pact.startTs);
  const memberRows = snapshot.members.map((member) => ({
    key: member.owner as string,
    you: member.owner === wallet,
    status: member.status,
    name: names[member.owner] ?? null,
  }));

  return (
    <>
      <PactHero
        name={template.name}
        each={pact.minDeposit}
        memberCount={pact.memberCount}
        maxMembers={pact.maxMembers}
        startTs={pact.startTs}
        termEnd={pact.termEnd}
        status={pact.status === MATURED ? "matured" : pact.status === ACTIVE ? "active" : "open"}
        fundedCount={pact.fundedCount}
        minMembers={pact.minMembers}
        aside={
          <div className="flex flex-col gap-4">
            {!wallet ? <WalletGate /> : null}

            {!myMember && pact.status === OPEN ? (
              <Card pad="lg">
                <Eyebrow tone="brand">Join</Eyebrow>
                <h2 className="display mt-2 text-[26px] text-ink">Join this pact</h2>
                <p className="mt-2 text-sm leading-relaxed text-body-soft">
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
                    {busy === "join" ? "Confirming…" : `Join for ${formatUsdc(pact.minDeposit)}`}
                  </Button>
                  {!wallet ? (
                    <p className="mt-2 text-center text-xs text-muted">A wallet signs this step — connect one above.</p>
                  ) : null}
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

            <SolDripCard />
          </div>
        }
      />

      <section className="bg-alabaster">
        <div className="mx-auto w-full max-w-[1000px] px-6 py-12 sm:px-8 lg:py-16">
          <div className="flex flex-col gap-6">
            <TxState status={status} />

            {myMember && myMember.status === FUNDED ? (
              <Dashboard
                pact={pact}
                myMember={myMember}
                waivers={waivers}
                wallet={wallet!}
                busy={busy}
                ctx={ctx}
                run={run}
                members={memberRows}
                joinWindowOpen={joinWindowOpen}
                onNudge={wallet ? (key) => void nudge(key) : undefined}
                nudgingKey={nudging}
                nudgeStatus={nudgeStatus}
              />
            ) : null}

            {myMember && myMember.status === EXITED ? (
              <Empty>You left this pact. Your money is back in your wallet.</Empty>
            ) : null}
            {myMember && myMember.status === WAIVED ? (
              <Empty>The group let you out with your interest. Take care.</Empty>
            ) : null}
            {myMember && myMember.status === CLAIMED ? <Empty>All settled — your payout is in your wallet.</Empty> : null}

            {/* While the pact runs, the members list lives inside the dark hero card. */}
            {myMember && myMember.status === FUNDED && pact.status === ACTIVE ? null : (
              <Card pad="lg">
                <SectionTitle hint={`${memberRows.length} in`}>Who&apos;s in</SectionTitle>
                <MembersList
                  members={memberRows}
                  joinWindowOpen={joinWindowOpen}
                  onNudge={wallet ? (key) => void nudge(key) : undefined}
                  nudgingKey={nudging}
                />
                <TxState status={nudgeStatus} />
              </Card>
            )}

            <Card pad="lg">
              <SectionTitle hint="anyone can help">Back the Group Bonus</SectionTitle>
              <p className="text-sm leading-relaxed text-body-soft">
                Anyone can add a little extra to the group bonus. It is paid out when enough people finish.
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-4 w-auto"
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
                Add $5 to the Group Bonus
              </Button>
            </Card>

            <PactWall pact={address} from={wallet} names={names} />

            <RulesCard
              template={pact.template}
              minDeposit={pact.minDeposit}
              startTs={pact.startTs}
              termEnd={pact.termEnd}
              completionBps={pact.completionBps}
            />

            {/* Addresses stay out of the main UI (brand rule): one collapsed drawer. */}
            <details className="text-center">
              <summary className="cursor-pointer list-none text-xs font-medium text-muted underline-offset-2 hover:underline">
                Details
              </summary>
              <p className="mt-2 text-xs tabular-nums text-muted">Pact {address} · devnet</p>
            </details>
          </div>
        </div>
      </section>
    </>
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
  // Presentation-only: the transfer is sent, so the confirm step is next.
  const [stage, setStage] = useState<1 | 2 | 3>(1);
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
    setStage(3);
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
    setStage(3);
    await refresh();
  }

  return (
    <Card pad="lg">
      <FundSteps current={stage} />
      <h2 className="display mt-5 text-[26px] text-ink">Deposit {formatUsdc(due)}</h2>
      <p className="mt-2 text-sm leading-relaxed text-body-soft">
        Your money sits in a group safe that only the pact can move. You keep it even if you leave.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <Button onClick={() => void addMoney()} loading={busy === "fund"} disabled={!ctx || busy !== null}>
          {busy === "fund" ? "Confirming…" : `Deposit ${formatUsdc(due)}`}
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
        {hydrated && pollarEnabled ? (
          <PollarPay
            pactAddress={pact}
            wallet={wallet}
            amount={due}
            onSent={async () => {
              setStage(2);
              await refresh();
            }}
          />
        ) : null}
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
        {busy ? "Confirming…" : "Send with Pollar"}
      </Button>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Pollar sends {formatUsdc(amount)} from your email wallet into this pact&apos;s deposit address. Nothing else to
        install.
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
  members,
  joinWindowOpen,
  onNudge,
  nudgingKey,
  nudgeStatus,
}: {
  pact: NonNullable<ReturnType<typeof usePact>["snapshot"]>["pact"];
  myMember: NonNullable<ReturnType<typeof usePact>["snapshot"]>["members"][number];
  waivers: NonNullable<ReturnType<typeof usePact>["snapshot"]>["waivers"];
  wallet: string;
  busy: string | null;
  ctx: Ctx;
  run: Run;
  members: (InviteMember & { name?: string | null })[];
  joinWindowOpen: boolean;
  onNudge?: (key: string) => void;
  nudgingKey: string | null;
  nudgeStatus: TxStatus;
}) {
  const [confirmExit, setConfirmExit] = useState(false);
  const [confirmOpenExit, setConfirmOpenExit] = useState(false);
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
      {/* The one dark money surface: deposit, ticking interest, time, members. */}
      {pact.status === ACTIVE ? (
        <PactBalanceCard
          status="active"
          deposit={myMember.principal}
          interest={myMember.interest}
          groupBonus={keepIfStay}
          startTs={pact.startTs}
          termEnd={pact.termEnd}
          members={members}
          joinWindowOpen={joinWindowOpen}
          onNudge={onNudge}
          nudgingKey={nudgingKey}
        />
      ) : null}

      {pact.status === ACTIVE ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Stat
            label="Your payout at the end"
            value={formatUsdc(myMember.totalAtMaturity)}
            sub="deposit + interest + group bonus"
          />
          <Stat
            label="Everyone's date"
            value={<span className="text-[22px]">{formatDate(pact.termEnd)}</span>}
            sub="one date for the whole group"
          />
        </div>
      ) : null}

      {nudgeStatus ? <TxState status={nudgeStatus} /> : null}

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
              <LeaveEarlyConfirm
                phase="active"
                deposit={myMember.principal}
                interest={myMember.interest}
                busy={busy === "exit"}
                onCancel={() => setConfirmExit(false)}
                onConfirm={() =>
                  ctx &&
                  run(
                    "exit",
                    "Transferring your deposit back…",
                    () => earlyExit(ctx, pact.address, pact.mint),
                    "You're out. Your money is back in your wallet.",
                  )
                }
              />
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
          {confirmOpenExit ? (
            <div className="mt-4">
              <LeaveEarlyConfirm
                phase="open"
                deposit={myMember.principal}
                interest={0n}
                busy={busy === "exit"}
                onCancel={() => setConfirmOpenExit(false)}
                onConfirm={() =>
                  ctx &&
                  run(
                    "exit",
                    "Refunding your deposit…",
                    () => earlyExit(ctx, pact.address, pact.mint),
                    "You're out, and your money is back in your wallet.",
                  )
                }
              />
            </div>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="mt-3"
              disabled={busy !== null}
              onClick={() => setConfirmOpenExit(true)}
            >
              Leave and take back {formatUsdc(myMember.principal)}
            </Button>
          )}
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
