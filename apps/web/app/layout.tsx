import type { Metadata } from "next";
import { Inter, Oswald } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { Providers } from "@/components/providers";

const oswald = Oswald({ variable: "--font-oswald", subsets: ["latin"], weight: ["700"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], weight: ["400", "600", "700"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Pact — save together",
  description:
    "A group commitment savings pact. Everyone locks the same amount toward one date. You never lose money you put in.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${oswald.variable} ${inter.variable} h-full`}>
      <body className="min-h-full bg-alabaster text-body">
        <Providers>
          <header className="sticky top-0 z-20 border-b border-hairline bg-white/95 backdrop-blur">
            <div className="mx-auto flex w-full max-w-md items-center justify-between px-5 py-3">
              <Link href="/" aria-label="Pact home" className="flex items-center gap-3">
                {/* Sharp crimson badge: never a pill (brand rule). */}
                <span className="display rounded-none bg-crimson px-2.5 py-1.5 text-[15px] text-white">PACT</span>
              </Link>
              <span className="eyebrow rounded-none border border-hairline px-2 py-1 text-[11px] text-muted">devnet</span>
            </div>
          </header>
          <main className="mx-auto w-full max-w-md px-5 pb-16 pt-5">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
