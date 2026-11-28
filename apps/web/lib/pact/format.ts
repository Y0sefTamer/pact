// Plain-English formatting. No SCALE, no raw indices, no bps anywhere in the UI
// (AGENTS 4.7 / 4.8).
import { USDC_DECIMALS } from "./config.ts";

const usdc = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const usdcPrecise = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});

/** Base units (6 dp) -> "$12.34". */
export function formatUsdc(base: bigint | number, opts: { precise?: boolean } = {}): string {
  const value = Number(base) / 10 ** USDC_DECIMALS;
  if (opts.precise && value !== 0 && Math.abs(value) < 0.01) return usdcPrecise.format(value);
  return usdc.format(value);
}

/** Amounts that are better read as "0.004 USDC". */
export function formatTokenAmount(base: bigint | number): string {
  return `${(Number(base) / 10 ** USDC_DECIMALS).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  })} USDC`;
}

export const shortAddress = (address: string, chars = 4) =>
  address.length <= chars * 2 + 1 ? address : `${address.slice(0, chars)}…${address.slice(-chars)}`;

/** "2d 4h", "45m", "12s" - for countdowns and join windows. */
export function formatDuration(seconds: number): string {
  if (seconds <= 0) return "now";
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const secs = Math.floor(seconds % 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

export function formatDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Whole percentages only - the UI never shows basis points. */
export const percent = (part: number, whole: number) => (whole <= 0 ? 0 : Math.round((part / whole) * 100));

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
