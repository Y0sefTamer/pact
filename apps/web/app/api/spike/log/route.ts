import { NextResponse } from "next/server";

/**
 * Batch 0 evidence sink: the spike page forwards each probe line here so the
 * run leaves a real server-side log that can be pasted as proof.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { text?: string } | null;
  const text = body?.text?.slice(0, 2000) ?? "";
  if (!text) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  console.log(`[spike] ${text}`);
  return NextResponse.json({ ok: true });
}
