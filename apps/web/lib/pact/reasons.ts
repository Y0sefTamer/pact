// Reason tags stay on-chain as a u8; the words live here (AGENTS 4.7).
//
// The order below *is* the tag order: index 2 is "Income" everywhere the app
// reads or writes a reason, so the on-chain value and the label never drift.
export const WAIVER_REASONS = ["Medical", "Family", "Income", "Housing", "Other"] as const;

export const reasonLabel = (reason: number) => WAIVER_REASONS[reason] ?? WAIVER_REASONS[WAIVER_REASONS.length - 1];
