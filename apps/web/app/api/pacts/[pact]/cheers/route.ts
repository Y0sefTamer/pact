import { addCheer, listCheers } from "@/lib/social/store";
import { guarded } from "@/lib/server/api";
import { ADDRESS_RE, badRequest, isMember } from "@/lib/social/verify";

export async function GET(_request: Request, { params }: { params: Promise<{ pact: string }> }) {
  return guarded("cheers.get", async () => {
    const { pact } = await params;
    if (!ADDRESS_RE.test(pact)) return badRequest("Invalid pact address.");
    return Response.json({ ok: true, cheers: await listCheers(pact) });
  });
}

/** Cheers are optimistic in the UI but stored here; members only, 120 chars. */
export async function POST(request: Request, { params }: { params: Promise<{ pact: string }> }) {
  return guarded("cheers.post", async () => {
    const { pact } = await params;
    if (!ADDRESS_RE.test(pact)) return badRequest("Invalid pact address.");

    const body = (await request.json().catch(() => null)) as { from?: string; text?: string } | null;
    const from = body?.from ?? "";
    const text = body?.text ?? "";
    if (!ADDRESS_RE.test(from)) return badRequest("Connect a wallet first.");
    if (!text.trim()) return badRequest("Write something short first.");
    if (!(await isMember(pact, from))) return badRequest("Only members can cheer here.", 403);

    const cheer = await addCheer(pact, from, text);
    return Response.json({ ok: true, cheer, cheers: await listCheers(pact) });
  });
}
