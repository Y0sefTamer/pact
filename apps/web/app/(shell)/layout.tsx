import Link from "next/link";
import { WalletBar } from "@/components/wallet-bar";

// The phone-width app shell. Marketing (`/`) does not use this group, so the
// landing page can run full-width with its own dark nav.
export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-hairline bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-md items-center justify-between px-5 py-3">
          <Link href="/" aria-label="Pact home" className="flex items-center gap-3">
            {/* Sharp crimson badge: never a pill (brand rule). */}
            <span className="display rounded-none bg-crimson px-2.5 py-1.5 text-[15px] text-white">PACT</span>
          </Link>
          <span className="eyebrow rounded-none border border-hairline px-2 py-1 text-[11px] text-muted">devnet</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-md px-5 pb-16 pt-5">
        {/* Sign-in lives with the app screens, never on the marketing page. */}
        <div className="mb-5">
          <WalletBar />
        </div>
        {children}
      </main>
    </>
  );
}
