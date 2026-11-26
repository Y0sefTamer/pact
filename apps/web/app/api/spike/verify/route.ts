import { NextResponse } from "next/server";

const SERVER_API = "https://server.api.pollar.xyz/v3";

/**
 * Batch 0 Q4 probe: can our backend verify that a Solana wallet belongs to a
 * user of our Pollar app? Server API is secret-key authenticated, so this route
 * runs server-side only.
 */
export async function POST(request: Request) {
  const secret = process.env.POLLAR_SECRET_KEY;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "POLLAR_SECRET_KEY not set on the server" },
      { status: 500 },
    );
  }

  const body = (await request.json().catch(() => null)) as { address?: string } | null;
  const address = body?.address?.trim() ?? "";
  if (!address) {
    return NextResponse.json({ ok: false, error: "address required" }, { status: 400 });
  }

  try {
    const res = await fetch(`${SERVER_API}/users?q=${encodeURIComponent(address)}&limit=5`, {
      headers: { "x-pollar-api-key": secret },
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      code?: string;
      content?: { items?: Array<{ id?: string; wallets?: Array<{ network?: string; public_key?: string }> }> };
    };

    const items = json.content?.items ?? [];
    const match = items.find((user) =>
      (user.wallets ?? []).some(
        (wallet) => wallet.network === "SOLANA" && wallet.public_key === address,
      ),
    );

    return NextResponse.json({
      ok: res.ok && json.success === true,
      httpStatus: res.status,
      code: json.code ?? null,
      userFound: Boolean(match),
      userId: match?.id ?? null,
      walletsForAddress:
        items.find((user) =>
          (user.wallets ?? []).some((wallet) => wallet.public_key === address),
        )?.wallets ?? [],
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: "server api unreachable", detail: (error as Error).message },
      { status: 502 },
    );
  }
}
