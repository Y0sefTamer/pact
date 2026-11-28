"use client";

// The Pact Wall: cheers and nudges live off-chain (AGENTS 4.7). Cheers are the
// one optimistic write in the product; nudges are private and never optimistic.
//
// `PactWallView` is pure so `/design` can render every state without a pact.

import { useEffect, useState } from "react";
import { shortAddress } from "@/lib/pact/format";
import { useNow } from "@/lib/use-clock";
import { Button, Card, SectionTitle, TxState, type TxStatus } from "./ui";

export interface WallCheer {
  from: string;
  text: string;
  at: number;
}

function timeAgo(at: number, now: number | null): string {
  if (now === null) return "just now";
  const seconds = Math.max(0, now - at);
  if (seconds < 60) return "just now";
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)}h ago`;
  return `${Math.floor(seconds / 86_400)}d ago`;
}

function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = (words.length >= 2 ? `${words[0][0]}${words[1][0]}` : name.slice(0, 2)).toUpperCase();
  return (
    <span
      aria-hidden
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline bg-alabaster text-[11px] font-bold text-muted"
    >
      {initials}
    </span>
  );
}

/** The wall itself: names come from profiles, falling back to a short address. */
export function PactWallView({
  cheers,
  names,
  canPost,
  text,
  onTextChange,
  onSend,
  busy,
  status,
  now: pinnedNow,
}: {
  cheers: WallCheer[];
  /** Wallet address -> display name from the pact's member profiles. */
  names: Record<string, string>;
  /** False when the viewer is not a member: they can read, not write. */
  canPost: boolean;
  text: string;
  onTextChange: (value: string) => void;
  onSend: () => void;
  busy: boolean;
  status: TxStatus;
  now?: number | null;
}) {
  const live = useNow(30_000);
  const now = pinnedNow !== undefined ? pinnedNow : live;

  return (
    <Card pad="lg">
      <SectionTitle hint={`${cheers.length} ${cheers.length === 1 ? "cheer" : "cheers"}`}>The Pact Wall</SectionTitle>

      {cheers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-hairline bg-white px-4 py-8 text-center text-sm text-muted">
          No cheers yet. Be the first to say something kind.
        </p>
      ) : (
        <ul className="space-y-1">
          {cheers.slice(-12).map((cheer, index) => {
            const name = names[cheer.from] ?? shortAddress(cheer.from, 4);
            return (
              <li key={`${cheer.at}-${index}`} className="flex items-start gap-3 border-b border-hairline py-3 last:border-0">
                <Avatar name={name} />
                <div className="min-w-0">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="font-semibold text-ink">{name}</span>
                    <span className="text-xs tabular-nums text-muted">{timeAgo(cheer.at, now)}</span>
                  </p>
                  <p className="mt-0.5 break-words text-sm leading-relaxed text-body">{cheer.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canPost ? (
        <div className="mt-4 flex gap-2">
          <input
            value={text}
            maxLength={120}
            size={1}
            onChange={(event) => onTextChange(event.target.value)}
            placeholder="Say something encouraging"
            className="w-full min-w-0 flex-1 rounded-xl border border-hairline bg-white px-3 py-2 text-sm text-ink placeholder:text-muted-quiet focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson"
            aria-label="Cheer"
          />
          <Button size="sm" onClick={onSend} loading={busy} disabled={!text.trim()}>
            {busy ? "Posting…" : "Cheer"}
          </Button>
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted">Cheers are for members. Join the pact to add one.</p>
      )}

      <p className="mt-3 text-xs leading-relaxed text-muted">
        Nudges are private, one a day, and only while someone hasn&apos;t deposited yet. They never mention money.
      </p>
      <TxState status={status} />
    </Card>
  );
}

/** Data wrapper: loads cheers and profile names for one pact. */
export function PactWall({ pact, from, names }: { pact: string; from: string | null; names: Record<string, string> }) {
  const [cheers, setCheers] = useState<WallCheer[]>([]);
  const [profiles, setProfiles] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [status, setStatus] = useState<TxStatus>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetch(`/api/pacts/${pact}`)
      .then(
        (response) =>
          response.json() as Promise<{
            cheers?: WallCheer[];
            profiles?: { owner: string; name: string }[];
          }>,
      )
      .then((json) => {
        if (!alive) return;
        if (json.cheers) setCheers(json.cheers);
        if (json.profiles) {
          setProfiles(Object.fromEntries(json.profiles.map((profile) => [profile.owner, profile.name])));
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [pact]);

  async function send() {
    if (!from || !text.trim()) return;
    const optimistic = { from, text: text.trim(), at: Date.now() / 1000 };
    setCheers((current) => [...current, optimistic]);
    setText("");
    setBusy(true);
    setStatus({ kind: "pending", message: "Posting…" });
    try {
      const response = await fetch(`/api/pacts/${pact}/cheers`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ from, text: optimistic.text }),
      });
      const json = (await response.json()) as { ok?: boolean; error?: string; cheers?: WallCheer[] };
      if (!response.ok || !json.ok) throw new Error(json.error ?? "Could not post");
      if (json.cheers) setCheers(json.cheers);
      setStatus({ kind: "success", message: "Cheer posted." });
    } catch (error) {
      setCheers((current) => current.filter((cheer) => cheer !== optimistic));
      setStatus({ kind: "error", message: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <PactWallView
      cheers={cheers}
      names={{ ...profiles, ...names }}
      canPost={Boolean(from)}
      text={text}
      onTextChange={setText}
      onSend={() => void send()}
      busy={busy}
      status={status}
    />
  );
}
