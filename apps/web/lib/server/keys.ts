// Server-only keypair loading for the two signing roles the API has:
//
//   signer  - mint authority for the devnet faucet and the crank fee payer
//   drip    - the devnet SOL drip fee payer (falls back to `signer`)
//
// Local dev uses files (`*_KEYPAIR_PATH`); a hosted deploy has no filesystem, so
// each role also accepts the secret itself in an env var (`*_KEYPAIR`), either a
// 64-byte JSON array or a base58 secret key. Serverless-safe either way.
//
// Key material never leaves this module: no branch logs it, returns it, or puts
// it in an error message. `KeyConfigError` names the variables it looked at and
// nothing else.
import { readFileSync } from "node:fs";
import { createKeyPairSignerFromBytes, getBase58Encoder, type KeyPairSigner } from "@solana/kit";

export type KeyRole = "signer" | "drip";

interface KeySource {
  /** Env var holding the secret itself: base58 or a JSON byte array. */
  readonly valueVar: string;
  /** Env var holding a path to a keypair JSON file (local dev). */
  readonly pathVar: string;
}

const SOURCES: Record<KeyRole, KeySource[]> = {
  signer: [{ valueVar: "SOLANA_KEYPAIR", pathVar: "SOLANA_KEYPAIR_PATH" }],
  // The drip wallet may be its own key; otherwise reuse the main one.
  drip: [
    { valueVar: "DRIP_KEYPAIR", pathVar: "DRIP_KEYPAIR_PATH" },
    { valueVar: "SOLANA_KEYPAIR", pathVar: "SOLANA_KEYPAIR_PATH" },
  ],
};

export class KeyConfigError extends Error {
  /** Variable names that were checked - safe to show and to log. */
  readonly variables: string[];
  readonly missing: boolean;

  constructor(message: string, variables: string[], missing: boolean) {
    super(message);
    this.name = "KeyConfigError";
    this.variables = variables;
    this.missing = missing;
  }
}

/** One parse per role per process: the same signer is reused across requests. */
const signers = new Map<KeyRole, Promise<KeyPairSigner>>();

/** True when the role *could* be configured, without parsing anything. */
export function keyConfigured(role: KeyRole): boolean {
  return SOURCES[role].some(
    (source) => Boolean(process.env[source.valueVar]?.trim()) || Boolean(process.env[source.pathVar]?.trim()),
  );
}

/** Env var names for a role, for error details and docs. Never values. */
export function keyVariables(role: KeyRole): string[] {
  return SOURCES[role].flatMap((source) => [source.valueVar, source.pathVar]);
}

/**
 * Loads (and caches) the signer for a role.
 *
 * @throws KeyConfigError when nothing is configured, or the secret cannot be
 *         parsed - the message names the variables and never the material.
 */
export function keySigner(role: KeyRole): Promise<KeyPairSigner> {
  const cached = signers.get(role);
  if (cached) return cached;

  const loading = load(role);
  signers.set(role, loading);
  // A failed read must not poison the cache: a later request may follow a fix.
  loading.catch(() => signers.delete(role));
  return loading;
}

async function load(role: KeyRole): Promise<KeyPairSigner> {
  const variables = keyVariables(role);
  const secret = readSecret(role);

  let bytes: Uint8Array;
  try {
    bytes = decodeSecret(secret.raw);
  } catch {
    throw new KeyConfigError(
      `The ${role} key in ${secret.source} is not a usable Solana secret key.`,
      variables,
      false,
    );
  }

  try {
    return await createKeyPairSignerFromBytes(bytes);
  } catch {
    // Thrown by Kit when the private half does not match the public half.
    throw new KeyConfigError(`The ${role} key in ${secret.source} is not a valid 64-byte keypair.`, variables, false);
  }
}

interface SecretSource {
  /** The raw text: base58 or JSON. Never logged, never returned. */
  raw: string;
  /** Which env var it came from (a name, not a value). */
  source: string;
}

function readSecret(role: KeyRole): SecretSource {
  for (const source of SOURCES[role]) {
    const inline = process.env[source.valueVar]?.trim();
    if (inline) return { raw: inline, source: source.valueVar };

    const path = process.env[source.pathVar]?.trim();
    if (!path) continue;

    try {
      return { raw: readFileSync(/*turbopackIgnore: true*/ path, "utf8"), source: source.pathVar };
    } catch {
      throw new KeyConfigError(
        `${source.pathVar} points at a file this server can't read. On Vercel use ${source.valueVar} instead.`,
        keyVariables(role),
        false,
      );
    }
  }

  throw new KeyConfigError(
    `The ${role} key isn't configured on this server. Set ${keyVariables(role).join(" or ")}.`,
    keyVariables(role),
    true,
  );
}

/**
 * A 64-byte secret as either a JSON number array (what `solana-keygen` writes)
 * or a base58 string (what wallets show). Rejects anything else before Kit sees
 * it, so a malformed value is a config error and not a crash.
 */
function decodeSecret(raw: string): Uint8Array {
  const text = raw.trim();
  if (text.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("invalid JSON");
    }
    if (
      !Array.isArray(parsed) ||
      parsed.length !== 64 ||
      !parsed.every((value) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 255)
    ) {
      throw new Error("expected 64 bytes");
    }
    return Uint8Array.from(parsed as number[]);
  }

  // Base58 secrets are ~87-88 characters; guard the length before decoding.
  if (text.length < 80 || text.length > 100) throw new Error("expected base58");
  const bytes = Uint8Array.from(getBase58Encoder().encode(text));
  if (bytes.length !== 64) throw new Error("expected 64 bytes");
  return bytes;
}

/** Public address of a role, for diagnostics (an address is not a secret). */
export async function keyAddress(role: KeyRole): Promise<string> {
  return (await keySigner(role)).address;
}
