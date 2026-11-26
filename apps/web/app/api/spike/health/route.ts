import { NextResponse } from "next/server";

/**
 * Batch 0 diagnostics: read the Pollar app config with the publishable key so we
 * can confirm allowed origin, enabled chains and tokens without the browser.
 */
export async function GET() {
  const apiKey = process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY;
  if (!apiKey) {
    return NextResponse.json({ ok: false, error: "publishable key missing" }, { status: 500 });
  }

  try {
    const res = await fetch("https://sdk.api.pollar.xyz/v3/applications/config", {
      headers: {
        "x-pollar-api-key": apiKey,
        "x-pollar-sdk": "@pollar/core/0.12.0",
        origin: "http://localhost:3000",
      },
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const content = (json.content ?? {}) as Record<string, unknown>;

    return NextResponse.json({
      ok: res.ok,
      httpStatus: res.status,
      code: json.code ?? null,
      name: content.name ?? null,
      chains: content.chains ?? content.enabledChains ?? null,
      tokens: content.tokens ?? content.assets ?? null,
      configKeys: Object.keys(content).slice(0, 40),
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: (error as Error).message }, { status: 502 });
  }
}
