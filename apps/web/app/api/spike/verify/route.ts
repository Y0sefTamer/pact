import { NextResponse } from "next/server";

const SERVER_API = "https://server.api.pollar.xyz/v3";

type PollarUser = {
  id?: string;
  wallets?: Array<{ network?: string; public_key?: string }>;
};

/**
 * Batch 0 Q4 probe: can our backend verify that a Solana wallet belongs to a
 * user of our Pollar app?
 *
 * There is no server-side session introspection endpoint (client sessions are
 * DPoP-bound to the browser key), so the checks we can actually run are:
 *   1. the secret-key Server API accepts our key, and
 *   2. the wallet belongs to a user of this app.
 * The `q` filter does not match Solana addresses, so scan the user pages.
 */
export async function POST(request: Request) {
  const secret = process.env.POLLAR_SECRET_KEY;
  if (!secret) {
    return NextResponse.json({ ok: false, error: "POLLAR_SECRET_KEY not set on the server" }, { status: 500 });
  }

  const body = (await request.json().catch(() => null)) as { address?: string } | null;
  const address = body?.address?.trim() ?? "";
  if (!address) {
    return NextResponse.json({ ok: false, error: "address required" }, { status: 400 });
  }

  try {
    for (let page = 1; page <= 10; page += 1) {
      const res = await fetch(`${SERVER_API}/users?limit=200&page=${page}`, {
        headers: { "x-pollar-api-key": secret },
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        code?: string;
        content?: { items?: PollarUser[]; totalPages?: number };
      };

      if (!res.ok || json.success !== true) {
        return NextResponse.json(
          { ok: false, httpStatus: res.status, code: json.code ?? null },
          { status: 200 },
        );
      }

      const items = json.content?.items ?? [];
      const match = items.find((user) =>
        (user.wallets ?? []).some(
          (wallet) => wallet.network === "SOLANA" && wallet.public_key === address,
        ),
      );

      if (match) {
        return NextResponse.json({
          ok: true,
          verified: true,
          userId: match.id ?? null,
          method: "server-api user wallet lookup",
        });
      }

      if (!json.content?.totalPages || page >= json.content.totalPages) break;
    }

    return NextResponse.json({
      ok: true,
      verified: false,
      method: "server-api user wallet lookup",
      note: "no user of this app owns that wallet",
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: "server api unreachable", detail: (error as Error).message }, { status: 502 });
  }
}
