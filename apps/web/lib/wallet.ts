import { CONTRACTS, type Asset } from "./config";
import { waitForTx } from "./chain";

// window.meWallet from the Meta Earth Wallet extension (docs/ARCHITECTURE.md §10). Every
// method takes ONE argument, a JSON string; anything else hangs until the bridge's 5 min timeout.
type Bridge = {
  connect(params: string): Promise<{ status: string; addressList?: string[]; message?: string }>;
  disconnect(params: string): Promise<unknown>;
  // Accounts this site may use, or `{ status: "error", message: "not authorized" }`; never opens a popup.
  getAccount(params: string): Promise<{ status?: string; message?: string; addressList?: { address: string }[] }>;
  requestTransaction(params: string): Promise<{ txHash?: string; status?: string; message?: string }>;
  on(event: "accountsChanged", fn: (payload: unknown) => void): void;
  off(event: "accountsChanged", fn: (payload: unknown) => void): void;
};

export const bridge = (): Bridge | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { meWallet?: Bridge }).meWallet;

export async function connect(): Promise<string> {
  const w = bridge();
  if (!w) throw new Error("Meta Earth Wallet is not installed in this browser.");
  const r = await w.connect(JSON.stringify({}));
  if (r.status !== "success" || !r.addressList?.length) {
    throw new Error(r.message === "cancelled" ? "Connection cancelled in the wallet." : (r.message ?? "The wallet refused to connect."));
  }
  return r.addressList[0];
}

export const disconnect = () => bridge()?.disconnect(JSON.stringify({}));

/**
 * True only when the wallet says this site lost `saved`. Its answer can take minutes (it may wait
 * for the wallet UI), so callers use the saved address meanwhile; signing still needs the wallet.
 */
export async function revoked(saved: string): Promise<boolean> {
  const r = await bridge()?.getAccount(JSON.stringify({}));
  if (r?.status === "error") return r.message === "not authorized";
  return !!r?.addressList && !r.addressList.some((a) => a.address === saved);
}

type Coin = { denom: string; amount: string };

export type Sent = (txHash: string) => void;

/** Sign and broadcast one contract call, then wait for its block. Returns the tx hash. */
export async function execute(sender: string, contract: string, msg: object, funds?: Coin[], onSent?: Sent): Promise<string> {
  const w = bridge();
  if (!w) throw new Error("Meta Earth Wallet is not installed in this browser.");
  const r = await w.requestTransaction(
    JSON.stringify({
      transactionType: "ContractExecution",
      initiatingAddress: sender,
      contractAddress: contract,
      msg: JSON.stringify(msg),
      ...(funds && { funds: JSON.stringify(funds) }),
    }),
  );
  if (!r?.txHash) {
    throw new Error(r?.message === "cancelled" ? "Transaction cancelled in the wallet." : (r?.message ?? "The wallet did not send the transaction."));
  }
  onSent?.(r.txHash);
  await waitForTx(r.txHash);
  return r.txHash;
}

/**
 * Send tokens into the market with a hook (`supply`, `repay` or `liquidate`). Native MEC goes
 * as funds; an MRC-20 token goes through its own `send`.
 */
export function sendToMarket(sender: string, asset: Asset, amount: bigint, hook: object, onSent?: Sent): Promise<string> {
  if ("native" in asset.info) {
    return execute(sender, CONTRACTS.market, hook, [{ denom: asset.info.native.denom, amount: amount.toString() }], onSent);
  }
  const send = { contract: CONTRACTS.market, amount: amount.toString(), msg: btoa(JSON.stringify(hook)) };
  return execute(sender, asset.info.cw20.contract_addr, { send }, undefined, onSent);
}
