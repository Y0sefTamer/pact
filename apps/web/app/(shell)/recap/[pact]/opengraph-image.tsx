import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { formatUsdc } from "@/lib/pact/format";
import { createRpc, loadPact } from "@/lib/pact/read";
import { RPC_URL } from "@/lib/pact/config";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Pact recap";

// Literal hex values live only here: Satori does not resolve CSS variables
// (docs/brand.md). They must match the tokens in globals.css.
const INK = "#0D0E11";
const CHARCOAL = "#1E293B";
const CRIMSON = "#C80000";
const WHITE = "#FFFFFF";
const BODY_INVERT = "#CBD5E1";
const MUTED_QUIET = "#94A3B8";
const YIELD_BRIGHT = "#22C55E";

const money = (value: bigint) =>
  value > 0n && value < 10_000n ? formatUsdc(value, { precise: true }) : formatUsdc(value);

/** Oswald for the figures, read from public/. No font on disk, no crash. */
async function loadFont(file: string, weight: 400 | 700) {
  try {
    const data = await readFile(path.join(process.cwd(), "public/brand", file));
    return {
      name: "Oswald",
      data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer,
      weight,
      style: "normal" as const,
    };
  } catch {
    return null;
  }
}

const oswald = (async () => {
  const fonts = (await Promise.all([loadFont("oswald-400.woff", 400), loadFont("oswald-700.woff", 700)])).filter(
    (font): font is NonNullable<typeof font> => font !== null,
  );
  return fonts.length > 0 ? fonts : null;
})();

/** OG card: the recap numbers in the landing's language, no names, no reasons. */
export default async function Image({ params }: { params: Promise<{ pact: string }> }) {
  const { pact } = await params;
  const snapshot = await loadPact(createRpc(RPC_URL), pact as never, null).catch(() => null);
  const fonts = await oswald;

  const total = snapshot?.members.reduce((sum, member) => sum + member.principal, 0n) ?? 0n;
  const completed = snapshot?.members.filter((member) => member.status !== 2).length ?? 0;
  const count = snapshot?.members.length ?? 0;
  const interest = snapshot?.members.reduce((sum, member) => sum + member.interest, 0n) ?? 0n;
  const bonus = snapshot?.pact.completionMet ? snapshot.pact.completionPool : 0n;
  const longestHeld = snapshot
    ? Math.floor(
        snapshot.members.reduce((longest, member) => {
          const held = Math.max(0, snapshot.pact.termEnd - member.joinedAt);
          return Math.max(longest, held);
        }, 0) / 86_400,
      )
    : 0;

  const stats = [
    { label: "TOTAL SAVED", value: money(total), tone: WHITE },
    { label: "INTEREST EARNED", value: money(interest), tone: YIELD_BRIGHT },
    { label: "GROUP BONUS", value: money(bonus), tone: WHITE },
    { label: "LONGEST HELD", value: `${longestHeld} DAYS`, tone: WHITE },
  ];

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          height: "100%",
          padding: 64,
          background: INK,
          color: WHITE,
          fontFamily: fonts ? "Oswald" : "sans-serif",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* The circle motif, monochrome and clipped like the landing hero. */}
        <div
          style={{
            position: "absolute",
            right: -200,
            top: -220,
            width: 640,
            height: 640,
            borderRadius: 320,
            border: `1px solid ${CHARCOAL}`,
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: 10,
            top: -60,
            width: 360,
            height: 360,
            borderRadius: 180,
            border: `1px solid ${CHARCOAL}`,
            display: "flex",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              display: "flex",
              background: CRIMSON,
              color: WHITE,
              padding: "10px 18px",
              fontSize: 30,
              fontWeight: 700,
              letterSpacing: "0.04em",
            }}
          >
            PACT
          </div>
          <div style={{ display: "flex", fontSize: 24, color: MUTED_QUIET, letterSpacing: "0.12em" }}>
            GROUP SAVINGS RECAP
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              fontSize: 88,
              fontWeight: 700,
              lineHeight: 1.02,
              letterSpacing: "-0.01em",
              textTransform: "uppercase",
              maxWidth: 980,
            }}
          >
            {`${completed} of ${count} finished together`}
          </div>
          <div style={{ display: "flex", width: 96, height: 8, background: CRIMSON, marginTop: 28 }} />
        </div>

        <div style={{ display: "flex", gap: 40 }}>
          {stats.map((stat) => (
            <div key={stat.label} style={{ display: "flex", flexDirection: "column", minWidth: 210 }}>
              <div style={{ display: "flex", height: 2, background: CHARCOAL, marginBottom: 16 }} />
              <div style={{ display: "flex", fontSize: 18, color: MUTED_QUIET, letterSpacing: "0.1em" }}>
                {stat.label}
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: 44,
                  fontWeight: 700,
                  color: stat.tone,
                  marginTop: 8,
                  lineHeight: 1.05,
                }}
              >
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24 }}>
          <div style={{ display: "flex", fontSize: 24, color: BODY_INVERT }}>
            Your deposit was never at risk.
          </div>
          <div
            style={{
              display: "flex",
              background: CRIMSON,
              color: WHITE,
              padding: "14px 24px",
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.06em",
            }}
          >
            START YOUR OWN PACT
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: fonts ?? undefined },
  );
}
