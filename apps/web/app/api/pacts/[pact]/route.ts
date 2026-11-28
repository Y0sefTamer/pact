import { StoreValidationError, getPactMeta, listCheers, listProfiles, upsertPactMeta } from "@/lib/social/store";
import { guarded, jsonError } from "@/lib/server/api";
import { ADDRESS_RE, badRequest } from "@/lib/social/verify";

/** Pact wall payload: title/emoji, member display names and the cheers. */
export async function GET(_request: Request, { params }: { params: Promise<{ pact: string }> }) {
  return guarded("pacts.get", async () => {
    const { pact } = await params;
    if (!ADDRESS_RE.test(pact)) return badRequest("Invalid pact address.");
    const [meta, profiles, cheers] = await Promise.all([getPactMeta(pact), listProfiles(pact), listCheers(pact)]);
    return Response.json({ ok: true, meta, profiles, cheers });
  });
}

/** Pact title / emoji / member display name (off-chain only, AGENTS 4.7). */
export async function PATCH(request: Request, { params }: { params: Promise<{ pact: string }> }) {
  return guarded("pacts.patch", async () => {
    const { pact } = await params;
    if (!ADDRESS_RE.test(pact)) return badRequest("Invalid pact address.");

    const body = (await request.json().catch(() => null)) as
      | { title?: string; emoji?: string; owner?: string; name?: string }
      | null;
    if (!body) return badRequest("Expected a JSON body.");

    try {
      const meta = await upsertPactMeta(pact, { title: body.title, emoji: body.emoji });
      if (body.owner && body.name) {
        const { upsertProfile } = await import("@/lib/social/store");
        const { isMember } = await import("@/lib/social/verify");
        if (!ADDRESS_RE.test(body.owner)) return badRequest("Invalid wallet address.");
        if (!(await isMember(pact, body.owner))) return badRequest("Only members can set a name.", 403);
        await upsertProfile(pact, body.owner, body.name);
      }
      return Response.json({ ok: true, meta });
    } catch (error) {
      // Validation messages from the store are written for humans; anything
      // else (a storage failure) is a real error and goes to the logger.
      if (error instanceof StoreValidationError) return jsonError(422, error.message);
      throw error;
    }
  });
}
