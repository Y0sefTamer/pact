import { StoreValidationError, addWaiverNote, listWaiverNotes } from "@/lib/social/store";
import { guarded, jsonError } from "@/lib/server/api";
import { ADDRESS_RE, badRequest, isMember } from "@/lib/social/verify";

/** Notes on a hardship request are visible to members only (never on-chain). */
export async function GET(request: Request, { params }: { params: Promise<{ pact: string }> }) {
  return guarded("waiver-notes.get", async () => {
    const { pact } = await params;
    const url = new URL(request.url);
    const waiver = url.searchParams.get("waiver") ?? "";
    const from = url.searchParams.get("from") ?? "";
    if (!ADDRESS_RE.test(pact) || !ADDRESS_RE.test(waiver) || !ADDRESS_RE.test(from)) {
      return badRequest("Invalid request.");
    }
    if (!(await isMember(pact, from))) return badRequest("Only members can read these notes.", 403);
    return Response.json({ ok: true, notes: await listWaiverNotes(pact, waiver) });
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ pact: string }> }) {
  return guarded("waiver-notes.post", async () => {
    const { pact } = await params;
    const body = (await request.json().catch(() => null)) as
      | { from?: string; waiver?: string; text?: string }
      | null;
    const from = body?.from ?? "";
    const waiver = body?.waiver ?? "";
    if (!ADDRESS_RE.test(pact) || !ADDRESS_RE.test(waiver) || !ADDRESS_RE.test(from)) {
      return badRequest("Invalid request.");
    }
    if (!(await isMember(pact, from))) return badRequest("Only members can add notes.", 403);

    try {
      const note = await addWaiverNote(pact, waiver, from, body?.text ?? "");
      return Response.json({ ok: true, note, notes: await listWaiverNotes(pact, waiver) });
    } catch (error) {
      if (error instanceof StoreValidationError) return jsonError(422, error.message);
      throw error;
    }
  });
}
