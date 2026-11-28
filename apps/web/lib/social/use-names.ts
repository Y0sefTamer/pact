"use client";

// Member display names are off-chain (AGENTS 4.7): the pact's profiles come from
// `/api/pacts/[pact]`, and every screen falls back to a short address when a
// member has not set one.

import { useEffect, useState } from "react";

export function useMemberNames(pact: string | null): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!pact) return;
    let alive = true;
    void fetch(`/api/pacts/${pact}`)
      .then((response) => response.json() as Promise<{ profiles?: { owner: string; name: string }[] }>)
      .then((json) => {
        if (!alive || !json.profiles) return;
        setNames(Object.fromEntries(json.profiles.map((profile) => [profile.owner, profile.name])));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [pact]);

  return names;
}
