"use client";

// Client-side wallet + app providers.
//
// Rung 3 of AGENTS 4.6: Pollar handles onboarding/login and (in principle) the
// sponsored transfer into a member's inbox, while every program call is signed
// by a Wallet Standard wallet through Kit.
import { createClient } from "@solana/kit";
import { useConnect, useConnectedWallet, useDisconnect, useWalletStatus, useWallets } from "@solana/kit-plugin-wallet/react";
import { walletSigner, type ClientWithWallet } from "@solana/kit-plugin-wallet";
import { PollarProvider } from "@pollar/react";
import { createContext, useContext, type ReactNode } from "react";
import { useHydrated } from "@/lib/use-clock";

const SolanaContext = createContext<ClientWithWallet | null>(null);

// Built once at module scope: the wallet plugin is SSR-safe, and creating it
// during render trips Next's prerender guard on unstable time reads.
const client = createClient().use(walletSigner({ chain: "solana:devnet" } as never)) as ClientWithWallet;

export function Providers({ children }: { children: ReactNode }) {
  const apiKey = process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY;
  // PollarClient touches browser storage in its constructor, so it can only be
  // mounted after hydration (and its `Date.now()` would poison the prerender).
  const mounted = useHydrated();

  return (
    <SolanaContext.Provider value={client}>
      {mounted && apiKey ? <PollarProvider client={{ apiKey }}>{children}</PollarProvider> : children}
    </SolanaContext.Provider>
  );
}

export function useSolanaClient(): ClientWithWallet {
  const client = useContext(SolanaContext);
  if (!client) throw new Error("useSolanaClient must be used under <Providers>");
  return client;
}

export interface ConnectedWallet {
  status: ReturnType<typeof useWalletStatus>;
  address: string | null;
  signer: NonNullable<ReturnType<typeof useConnectedWallet>>["signer"];
  wallets: ReturnType<typeof useWallets>;
  connect: (wallet: ReturnType<typeof useWallets>[number]) => Promise<unknown>;
  disconnect: () => Promise<unknown>;
}

/** One hook for every component that needs the wallet. */
export function useWallet(): ConnectedWallet {
  const client = useSolanaClient();
  const status = useWalletStatus(client);
  const connected = useConnectedWallet(client);
  const wallets = useWallets(client);
  const connectAction = useConnect(client);
  const disconnectAction = useDisconnect(client);

  return {
    status,
    address: connected?.account.address ?? null,
    signer: connected?.signer ?? null,
    wallets,
    connect: (wallet) => connectAction.dispatchAsync(wallet),
    disconnect: () => disconnectAction.dispatchAsync(),
  };
}
