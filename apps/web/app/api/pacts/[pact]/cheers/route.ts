import { addCheer, listCheers } from "@/lib/social/store";
import { ADDRESS_RE, badRequest, isMember } from "@/lib/social/verify";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ pact: string }> }) {
  const { pact } = await params;
  if (!ADDRESS_RE.test(pact)) return badRequest("Invalid pact address.");
  return Response.json({ ok: true, cheers: listCheers(pact) });
}

/** Cheers are optimistic in the UI but stored here; members only, 120 chars. */
export async function POST(request: Request, { params }: { params: Promise<{ pact: string }> }) {
  const { pact } = await params;
  if (!ADDRESS_RE.test(pact)) return badRequest("Invalid pact address.");

  const body = (await request.json().catch(() => null)) as { from?: string; text?: string } | null;
  const from = body?.from ?? "";
  const text = body?.text ?? "";
  if (!ADDRESS_RE.test(from)) return badRequest("Connect a wallet first.");
  if (!text.trim()) return badRequest("Write something short first.");
  if (!(await isMember(pact, from))) return badRequest("Only members can cheer here.", 403);

  const cheer = addCheer(pact, from, text);
  return Response.json({ ok: true, cheer, cheers: listCheers(pact) });
}
