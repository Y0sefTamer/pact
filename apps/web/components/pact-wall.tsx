"use client";

// The Pact Wall: cheers live off-chain (AGENTS 4.7) and are optimistic.
import { useEffect, useState } from "react";
import { shortAddress } from "@/lib/pact/format";
import { Button, Card, SectionTitle, StatusBanner, type Status } from "./ui";

interface Cheer {
  from: string;
  text: string;
  at: number;
}

export function PactWall({ pact, from, names }: { pact: string; from: string | null; names: Record<string, string> }) {
  const [cheers, setCheers] = useState<Cheer[]>([]);
  const [profiles, setProfiles] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetch(`/api/pacts/${pact}`)
      .then(
        (response) =>
          response.json() as Promise<{
            cheers?: Cheer[];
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
      const json = (await response.json()) as { ok?: boolean; error?: string; cheers?: Cheer[] };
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
    <Card>
      <SectionTitle hint={`${cheers.length} cheer${cheers.length === 1 ? "" : "s"}`}>The Pact Wall</SectionTitle>
      {cheers.length === 0 ? (
        <p className="text-sm text-muted">No cheers yet. Be the first to say something kind.</p>
      ) : (
        <ul className="space-y-2">
          {cheers.slice(-12).map((cheer, index) => (
            <li
              key={`${cheer.at}-${index}`}
              className="rounded-xl border border-hairline bg-alabaster px-3 py-2 text-sm text-body"
            >
              <span className="font-semibold text-ink">
                {names[cheer.from] ?? profiles[cheer.from] ?? shortAddress(cheer.from)}
              </span>{" "}
              {cheer.text}
            </li>
          ))}
        </ul>
      )}
      {from ? (
        <div className="mt-3 flex gap-2">
          <input
            value={text}
            maxLength={120}
            onChange={(event) => setText(event.target.value)}
            placeholder="Say something encouraging"
            className="min-w-0 flex-1 rounded-xl border border-hairline bg-white px-3 py-2 text-sm text-ink placeholder:text-muted-quiet focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson"
            aria-label="Cheer"
          />
          <Button size="sm" onClick={() => void send()} loading={busy} disabled={!text.trim()}>
            Cheer
          </Button>
        </div>
      ) : null}
      <StatusBanner status={status} />
    </Card>
  );
}
