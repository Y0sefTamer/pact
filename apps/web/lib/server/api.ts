// Shared plumbing for the API route handlers: JSON errors, server-side logging
// and one place that strips anything secret-shaped out of a message.
//
// Hard rule (AGENTS "Solana Keychain" + section 4): never log key material,
// never put it in a response. Only `error.message` is ever surfaced, truncated,
// and passed through `redactSecrets` first.
import { NextResponse } from "next/server";

export interface ApiErrorBody {
  ok: false;
  error: string;
  detail?: string;
}

/** An error that already knows which HTTP status it deserves. */
export class ApiError extends Error {
  readonly status: number;
  readonly detail?: string;

  constructor(status: number, message: string, detail?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function jsonError(status: number, error: string, detail?: string) {
  return NextResponse.json<ApiErrorBody>({ ok: false, error, ...(detail ? { detail } : {}) }, { status });
}

const BASE58_RUN = /[1-9A-HJ-NP-Za-km-z]{64,}/g;
const BYTE_ARRAY = /\[\s*(?:\d{1,3}\s*,\s*){32,}\d{1,3}\s*\]/g;

/**
 * Removes things that look like secrets from text bound for a log line or a
 * response body: long base58 blobs (secret keys encode to ~88 chars) and
 * 64-byte JSON arrays.
 */
export function redactSecrets(text: string): string {
  return text.replace(BYTE_ARRAY, "[redacted]").replace(BASE58_RUN, "[redacted]");
}

/** Error message, trimmed and redacted, safe to hand back to a client. */
export function safeDetail(error: unknown, max = 300): string {
  const message = error instanceof Error ? error.message : String(error);
  return redactSecrets(message).slice(0, max);
}

/**
 * Logs the real error server-side. Context values must be non-secret by
 * construction: addresses, route names, counts - never env values.
 */
export function logFailure(route: string, error: unknown, context: Record<string, string | number> = {}) {
  const name = error instanceof Error ? error.name : "Error";
  const detail = safeDetail(error, 500);
  const suffix = Object.entries(context)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
  console.error(`[api:${route}] ${name}: ${detail}${suffix ? ` (${suffix})` : ""}`);
}

/**
 * Wraps a handler so every failure becomes a JSON body with a real status.
 * Never an empty 500, never a stack trace in the response.
 */
export async function guarded(route: string, handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    logFailure(route, error);
    if (error instanceof ApiError) {
      return jsonError(error.status, error.message, error.detail);
    }
    // A missing or unparseable server key is a deploy problem: 503 with the
    // variable names, never the material.
    if (error instanceof Error && error.name === "KeyConfigError") {
      const variables = (error as { variables?: string[] }).variables ?? [];
      return jsonError(503, error.message, variables.length ? `checked: ${variables.join(", ")}` : undefined);
    }
    return jsonError(
      statusFor(error),
      "Something went wrong on our end. Please try again.",
      process.env.NODE_ENV === "production" ? undefined : safeDetail(error),
    );
  }
}

/**
 * A missing Upstash config on a read-only serverless filesystem is a setup
 * problem, not a bug: report it as 503 so it is obvious in the logs.
 */
function statusFor(error: unknown): number {
  const code = (error as { code?: string } | null)?.code;
  if (code === "EROFS" || code === "EACCES" || code === "EPERM") return 503;
  if (error instanceof ApiError) return error.status;
  return 502;
}
