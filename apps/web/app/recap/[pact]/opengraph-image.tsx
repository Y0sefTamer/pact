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
          background: "linear-gradient(135deg, #052e21 0%, #065f46 100%)",
          color: "#ecfdf5",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, opacity: 0.85 }}>Pact · group savings recap</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", fontSize: 78, fontWeight: 700 }}>
            {`${completed} of ${snapshot?.members.length ?? 0} finished together`}
          </div>
          <div style={{ display: "flex", fontSize: 44, opacity: 0.9 }}>
            {`${formatUsdc(total)} saved · ${formatUsdc(interest, { precise: true })} interest · ${formatUsdc(bonus, { precise: true })} group bonus`}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 32, opacity: 0.75 }}>Principal was never at risk. Start your own pact.</div>
      </div>
    ),
    size,
  );
}
