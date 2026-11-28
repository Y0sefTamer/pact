// One lookup file for every error the UI can show. Nothing else in the app
// renders a raw program error (AGENTS 4.8).
//
// Anchor numbers a custom error as 6000 + its index in `errors.rs`, so the keys
// below are 6000 + position, in the same order as the Rust enum.

const PROGRAM_ERRORS: Record<number, string> = {
  6000: "That setting is out of range. Try a smaller percentage.",
  6001: "The end date has to come after the start date.",
  6002: "The member limits for this pact are invalid.",
  6003: "This pact is no longer open for new people.",
  6004: "The join window has closed.",
  6005: "The join window is still open - try again once it closes.",
  6006: "This pact is already full.",
  6007: "Not enough people funded this pact to start it.",
  6008: "This pact isn't running right now.",
  6009: "The term hasn't finished yet.",
  6010: "The term is over - you can collect instead.",
  6011: "This pact hasn't matured yet.",
  6012: "You're not active in this pact.",
  6013: "You haven't funded your pledge yet.",
  6014: "This pact has already used its hardship pass.",
  6015: "There's nobody eligible to support this request.",
  6016: "This hardship request has expired.",
  6017: "This hardship request has already gone through.",
  6018: "That amount doesn't look right.",
  6019: "The group's safe can't cover this payout yet.",
  6020: "This wallet isn't allowed to do that.",
  6021: "The numbers got too big - try a smaller amount.",
  6022: "That token isn't the one this pact uses.",
};

const GENERIC_ERRORS: Array<[RegExp, string]> = [
  [/user rejected|rejected the request|denied (the )?(transaction|request)|cancell?ed by user/i, "You cancelled the wallet prompt. Nothing was sent."],
  [/insufficient (lamports|funds)|insufficient sol/i, "Your wallet needs a little devnet SOL to pay the network fee."],
  [/blockhash not found|block height exceeded/i, "The network took too long to confirm. Please try again."],
  [/wallet not connected|no wallet|signer not found/i, "Connect a wallet first."],
  [/already in (use|progress)/i, "A transaction is already in flight. Give it a moment."],
  [/failed to fetch|network ?error|timeout/i, "Couldn't reach devnet. Check your connection and try again."],
];

/** Returns a sentence a friend could read. Never a raw program log. */
export function humanizeError(error: unknown): string {
  const message = extractMessage(error);

  const code = extractProgramCode(error);
  if (code !== null && PROGRAM_ERRORS[code]) return PROGRAM_ERRORS[code];

  // Anchor sometimes only puts the name in the log line.
  const named = message.match(/Error Code: (\w+)/)?.[1];
  if (named) {
    const index = ERROR_NAMES.indexOf(named);
    if (index >= 0 && PROGRAM_ERRORS[6000 + index]) return PROGRAM_ERRORS[6000 + index];
  }

  for (const [pattern, human] of GENERIC_ERRORS) {
    if (pattern.test(message)) return human;
  }

  if (/simulation failed|InstructionError/i.test(message)) {
    return "The network refused this transaction. Check the amount and try again.";
  }

  return "Something didn't go through. Please try again.";
}

const ERROR_NAMES = [
  "InvalidBps",
  "InvalidTerm",
  "InvalidMemberBounds",
  "PactNotOpen",
  "JoinWindowClosed",
  "JoinWindowOpen",
  "PactFull",
  "NotEnoughMembers",
  "NotActive",
  "TermNotOver",
  "TermEnded",
  "NotMatured",
  "MemberNotActive",
  "MemberNotFunded",
  "TooManyWaivers",
  "NoEligibleVoters",
  "WaiverExpired",
  "WaiverAlreadyExecuted",
  "InvalidAmount",
  "InsufficientVault",
  "Unauthorized",
  "MathOverflow",
  "WrongMint",
];

function extractProgramCode(error: unknown): number | null {
  const candidates: unknown[] = [error];
  if (error && typeof error === "object") {
    const anyError = error as Record<string, unknown>;
    candidates.push(anyError.cause, anyError.error, anyError.context);
    const context = anyError.context as Record<string, unknown> | undefined;
    if (context) candidates.push(context.__code, context.code);
  }
  for (const candidate of candidates) {
    const code = (candidate as { __code?: unknown } | undefined)?.__code;
    if (typeof code === "number" && code >= 6000 && code < 6200) return code;
    const numeric = (candidate as { code?: unknown } | undefined)?.code;
    if (typeof numeric === "number" && numeric >= 6000 && numeric < 6200) return numeric;
  }
  const message = extractMessage(error);
  const match = message.match(/(?:custom program error: 0x([0-9a-f]+))|(?:Error Number: (\d+))/i);
  if (match) {
    const value = match[1] ? Number.parseInt(match[1], 16) : Number(match[2]);
    if (value >= 6000 && value < 6200) return value;
  }
  if (/0x1770/.test(message)) return 6000;
  return null;
}

function extractMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    const logs = (error as Error & { logs?: string[] }).logs?.join("\n") ?? "";
    return `${error.message}\n${logs}`;
  }
  return String(error ?? "");
}
