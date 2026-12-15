"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { balance, position, type Position, type Profile } from "@/lib/chain";
import { MEC_GAS_RESERVE } from "@/lib/config";
import { loadMarkets, type Market } from "@/lib/market";
import { holdings, totals, type Action, type Holding, type Totals } from "@/lib/risk";
import { FIXTURE_ADDRESS, fixture, type DataMode, type Fixture } from "@/lib/fixtures";
import { useDataMode } from "@/lib/useDataMode";
import { usePoll } from "@/lib/usePoll";
import { bridge, connect as connectWallet, disconnect as disconnectWallet, revoked, type Sent } from "@/lib/wallet";

export type Tx = { label: string; phase: "wallet" | "block" | "done" | "error"; hash?: string; message?: string };

type Account = { position: Position; balances: Record<string, bigint> };

type AppState = {
  /** Dev-only fixture in use instead of chain data (break-ui toggle), or null. */
  mode: DataMode | null;
  fixture: Fixture | null;
  address: string | null;
  connect(): Promise<void>;
  disconnect(): void;
  walletError: string | null;
  markets: Market[] | null;
  marketsError: string | null;
  account: Account | null;
  holdings: Holding[];
  profile: Profile | null;
  totals: Totals | null;
  /** Spendable wallet balance: MEC keeps a little back for gas. */
  spendable(m: Market): bigint;
  tx: Tx | null;
  clearTx(): void;
  run(label: string, send: (onSent: Sent) => Promise<string>): Promise<boolean>;
  dialog: { action: Action; market: Market } | null;
  open(action: Action, market: Market): void;
  close(): void;
  reload(): void;
};

const Ctx = createContext<AppState | null>(null);
export const useApp = () => useContext(Ctx)!;

// The last connected address, so a reload reconnects without a wallet popup.
const SAVED = "dl-wallet";
const remember = (a: string | null) => {
  try {
    if (a) localStorage.setItem(SAVED, a);
    else localStorage.removeItem(SAVED);
  } catch {}
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [wallet, setWallet] = useState<string | null>(null);
  const setAddress = useCallback((a: string | null) => {
    remember(a);
    setWallet(a);
  }, []);
  const mode = useDataMode();
  // The NODE_ENV check folds to false in production builds, so the fixtures are dropped from the bundle.
  const fx = useMemo(() => (process.env.NODE_ENV !== "production" && mode ? fixture(mode) : null), [mode]);
  const address = fx ? FIXTURE_ADDRESS : wallet;
  const [walletError, setWalletError] = useState<string | null>(null);
  const [tx, setTx] = useState<Tx | null>(null);
  const [dialog, setDialog] = useState<AppState["dialog"]>(null);

  const markets = usePoll(`markets:${mode ?? "chain"}`, async () => fx?.markets ?? loadMarkets(), 20_000);
  const account = usePoll(address && `${address}:${mode ?? "chain"}`, async (): Promise<Account> => {
    if (fx) return { position: fx.position, balances: fx.balances };
    const [pos, ...bals] = await Promise.all([
      position(address!),
      ...(markets.data ?? []).map((m) => balance(address!, m.asset.info)),
    ]);
    const balances = Object.fromEntries((markets.data ?? []).map((m, i) => [m.asset.key, bals[i]]));
    return { position: pos, balances };
  });
  const reloadAccount = account.reload;
  const marketsLoaded = markets.data !== null;
  // Balances need the market list; fetch again once it arrives.
  useEffect(() => {
    if (marketsLoaded && address) reloadAccount();
  }, [marketsLoaded, address, reloadAccount]);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(SAVED);
    } catch {}
    if (!saved) return;
    setWallet(saved);
    // The answer can come minutes later; by then the user may have connected another account.
    revoked(saved).then(
      (gone) =>
        gone &&
        setWallet((w) => {
          if (w !== saved) return w;
          remember(null);
          return null;
        }),
      () => {},
    );
  }, [setAddress]);

  // Follow account switches inside the wallet.
  useEffect(() => {
    const w = bridge();
    if (!w || !wallet) return;
    const onChange = (payload: unknown) => {
      // shortcut: payload shape is undocumented; we accept a list of addresses, else ask to reconnect.
      const next = Array.isArray(payload) && typeof payload[0] === "string" ? payload[0] : null;
      setAddress(next);
    };
    w.on("accountsChanged", onChange);
    return () => w.off("accountsChanged", onChange);
  }, [wallet, setAddress]);

  const connect = useCallback(async () => {
    setWalletError(null);
    try {
      setAddress(await connectWallet());
    } catch (e) {
      setWalletError((e as Error).message);
    }
  }, [setAddress]);

  const disconnect = useCallback(() => {
    disconnectWallet()?.catch(() => {});
    setAddress(null);
  }, [setAddress]);

  const reloadMarkets = markets.reload;
  const reload = useCallback(() => {
    reloadMarkets();
    reloadAccount();
  }, [reloadMarkets, reloadAccount]);

  const run = useCallback<AppState["run"]>(
    async (label, send) => {
      if (fx) {
        setTx({ label, phase: "error", message: "Fixture data is on, so transactions are off. Remove ?data= from the URL." });
        return false;
      }
      setTx({ label, phase: "wallet" });
      try {
        const hash = await send((h) => setTx({ label, phase: "block", hash: h }));
        setTx({ label, phase: "done", hash });
        return true;
      } catch (e) {
        setTx((t) => ({ label, phase: "error", hash: t?.hash, message: (e as Error).message }));
        return false;
      } finally {
        reload();
      }
    },
    [reload, fx],
  );

  const value = useMemo<AppState>(() => {
    const hs = markets.data ? holdings(markets.data, account.data?.position ?? null) : [];
    const profile = account.data?.position.profile ?? null;
    return {
      mode,
      fixture: fx,
      address,
      connect,
      disconnect,
      walletError,
      markets: markets.data,
      marketsError: markets.error,
      account: account.data,
      holdings: hs,
      profile,
      totals: account.data ? totals(hs, Number(profile?.ltv_multiplier ?? 0)) : null,
      spendable(m) {
        const b = account.data?.balances[m.asset.key] ?? 0n;
        if (!("native" in m.asset.info)) return b;
        return b > MEC_GAS_RESERVE ? b - MEC_GAS_RESERVE : 0n;
      },
      tx,
      clearTx: () => setTx(null),
      run,
      dialog,
      open: (action, market) => {
        setTx((t) => (t?.phase === "error" ? null : t)); // an old failure must not show in the new dialog
        setDialog({ action, market });
      },
      close: () => setDialog(null),
      reload,
    };
  }, [mode, fx, address, connect, disconnect, walletError, markets.data, markets.error, account.data, tx, run, dialog, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
