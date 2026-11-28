// Reason tags stay on-chain as a u8; the words live here (AGENTS 4.7).
export const WAIVER_REASONS = [
  "Unexpected bills",
  "Lost income",
  "Medical costs",
  "Family emergency",
  "Something else",
] as const;

export const reasonLabel = (reason: number) => WAIVER_REASONS[reason] ?? WAIVER_REASONS[WAIVER_REASONS.length - 1];
