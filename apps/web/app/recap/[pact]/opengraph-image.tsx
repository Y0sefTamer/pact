import { ImageResponse } from "next/og";
import { formatUsdc } from "@/lib/pact/format";
import { createRpc, loadPact } from "@/lib/pact/read";
import { RPC_URL } from "@/lib/pact/config";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Pact recap";

/** OG card: the same recap numbers, no names and no waiver reasons. */
export default async function Image({ params }: { params: Promise<{ pact: string }> }) {
  const { pact } = await params;
  const snapshot = await loadPact(createRpc(RPC_URL), pact as never, null).catch(() => null);

  const total = snapshot?.members.reduce((sum, member) => sum + member.principal, 0n) ?? 0n;
  const completed = snapshot?.members.filter((member) => member.status !== 2).length ?? 0;
  const interest = snapshot?.members.reduce((sum, member) => sum + member.interest, 0n) ?? 0n;
  const bonus = snapshot?.pact.completionMet ? snapshot.pact.completionPool : 0n;

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          height: "100%",
          padding: 72,
          background: "#0D0E11",
          color: "#FFFFFF",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {/* Sharp crimson logo badge, same as the app header. */}
          <div
            style={{
              display: "flex",
              background: "#C80000",
              color: "#FFFFFF",
              padding: "10px 18px",
              fontSize: 30,
              fontWeight: 700,
              letterSpacing: "0.04em",
            }}
          >
            PACT
          </div>
          <div style={{ display: "flex", fontSize: 26, color: "#94A3B8", letterSpacing: "0.08em" }}>
            GROUP SAVINGS RECAP
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div
            style={{
              display: "flex",
              fontSize: 78,
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: "-0.01em",
              textTransform: "uppercase",
              maxWidth: 1000,
            }}
          >
            {`${completed} of ${snapshot?.members.length ?? 0} finished together`}
          </div>
          <div style={{ display: "flex", fontSize: 40, color: "#CBD5E1" }}>
            {`${formatUsdc(total)} deposited · ${formatUsdc(interest, { precise: true })} interest · ${formatUsdc(bonus, { precise: true })} group bonus`}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 28, color: "#94A3B8" }}>
          <div style={{ display: "flex", width: 56, height: 4, background: "#C80000" }} />
          <div style={{ display: "flex" }}>Your deposit was never at risk. Start your own pact.</div>
        </div>
      </div>
    ),
    size,
  );
}
