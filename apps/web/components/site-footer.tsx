// The landing page's dark footer, shared with every app screen so the product
// ends the same way everywhere.

const CONTAINER = "mx-auto w-full max-w-[1200px] px-8";

export function SiteFooter() {
  return (
    <footer className="bg-ink">
      <div className={`${CONTAINER} flex flex-col items-start justify-between gap-6 py-10 sm:flex-row sm:items-center`}>
        <span className="display rounded-none bg-crimson px-3.5 py-1.5 text-[20px] text-white">PACT</span>
        <p className="max-w-[640px] text-sm leading-[1.6] text-muted-quiet">
          Built on Solana with Pollar. Devnet demo: interest is simulated, and mainnet would use a lending protocol.
        </p>
      </div>
    </footer>
  );
}
