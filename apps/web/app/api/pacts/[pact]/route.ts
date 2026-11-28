import { getPactMeta, listCheers, listProfiles, upsertPactMeta } from "@/lib/social/store";
import { ADDRESS_RE, badRequest } from "@/lib/social/verify";

export const runtime = "nodejs";

/** Pact wall payload: title/emoji, member display names and the cheers. */
export async function GET(_request: Request, { params }: { params: Promise<{ pact: string }> }) {
  const { pact } = await params;
  if (!ADDRESS_RE.test(pact)) return badRequest("Invalid pact address.");
  return Response.json({
    ok: true,
    meta: getPactMeta(pact),
    profiles: listProfiles(pact),
    cheers: listCheers(pact),
  });
}

/** Pact title / emoji / member display name (off-chain only, AGENTS 4.7). */
export async function PATCH(request: Request, { params }: { params: Promise<{ pact: string }> }) {
  const { pact } = await params;
  if (!ADDRESS_RE.test(pact)) return badRequest("Invalid pact address.");

  const body = (await request.json().catch(() => null)) as
    | { title?: string; emoji?: string; owner?: string; name?: string }
    | null;
  if (!body) return badRequest("Expected a JSON body.");

  try {
    const meta = upsertPactMeta(pact, { title: body.title, emoji: body.emoji });
    if (body.owner && body.name) {
      const { upsertProfile } = await import("@/lib/social/store");
      const { isMember } = await import("@/lib/social/verify");
      if (!ADDRESS_RE.test(body.owner)) return badRequest("Invalid wallet address.");
      if (!(await isMember(pact, body.owner))) return badRequest("Only members can set a name.", 403);
      upsertProfile(pact, body.owner, body.name);
    }
    return Response.json({ ok: true, meta });
  } catch (error) {
    return badRequest((error as Error).message, 422);
  }
}
