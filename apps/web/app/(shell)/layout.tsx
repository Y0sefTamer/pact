import Link from "next/link";
import { AccountChips, AccountProvider } from "@/components/account";
import { SiteFooter } from "@/components/site-footer";

// Full-width shell that matches the landing page: slim obsidian bar, the page,
// then the same dark footer. Pages own their own container and hero band.
export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <AccountProvider>
      <div className="flex min-h-screen flex-col bg-alabaster">
        <header className="bg-ink">
          <div className="mx-auto flex w-full max-w-[1000px] items-center justify-between gap-3 px-6 py-2.5 sm:px-8">
            <Link
              href="/"
              aria-label="Pact home"
              className="display shrink-0 rounded-none bg-crimson px-3 py-1.5 text-[16px] text-white sm:text-[18px]"
            >
              PACT
            </Link>
            <AccountChips />
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <SiteFooter width="page" />
      </div>
    </AccountProvider>
  );
}
