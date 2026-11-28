import { canNudge, recordNudge } from "@/lib/social/store";
import { guarded } from "@/lib/server/api";
import { ADDRESS_RE, badRequest, loadSnapshot } from "@/lib/social/verify";

/**
 * A nudge goes only to an unfunded member, only while the join window is open,
 * once per recipient per day, and the message is fixed (never about money).
 */
export async function POST(request: Request, { params }: { params: Promise<{ pact: string }> }) {
  return guarded("nudge.post", async () => {
    const { pact } = await params;
    if (!ADDRESS_RE.test(pact)) return badRequest("Invalid pact address.");

    const body = (await request.json().catch(() => null)) as { from?: string; to?: string } | null;
    const from = body?.from ?? "";
    const to = body?.to ?? "";
    if (!ADDRESS_RE.test(from) || !ADDRESS_RE.test(to)) return badRequest("Invalid wallet address.");

    const snapshot = await loadSnapshot(pact);
    if (!snapshot) return badRequest("Pact not found.", 404);
    if (snapshot.pact.status !== 0) return badRequest("This pact has already started.", 409);

    const sender = snapshot.members.find((member) => member.owner === from);
    if (!sender) return badRequest("Only members can nudge.", 403);
    const recipient = snapshot.members.find((member) => member.owner === to);
    if (!recipient) return badRequest("That person isn't in this pact.");
    if (recipient.status !== 0) return badRequest("They've already added their money.");

    const windowOpen = Math.floor(Date.now() / 1000) < snapshot.pact.startTs;
    const allowed = await canNudge(pact, to, windowOpen);
    if (!allowed.ok) return badRequest(allowed.reason ?? "You can't nudge them right now.", 429);

    await recordNudge(pact, to);
    return Response.json({ ok: true, message: "Friendly nudge sent." });
  });
}
