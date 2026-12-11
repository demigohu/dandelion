import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { stringToPath } from "@cosmjs/crypto";
import { DirectSecp256k1HdWallet, type EncodeObject } from "@cosmjs/proto-signing";
import { SigningCosmWasmClient, type DeliverTxResponse } from "@cosmjs/cosmwasm-stargate";
import {
  MsgExecuteContract,
  MsgInstantiateContract,
  MsgMigrateContract,
  MsgStoreCode,
} from "cosmjs-types/cosmwasm/wasm/v1/tx.js";

export const CHAIN_ID = "mechain_400-1";
export const RPC = process.env.DANDELION_RPC ?? "https://beta-hub-26657.explorer-testnet.me";
const ROOT = new URL("../", import.meta.url);
const DEPLOYMENTS = new URL("deployments/testnet.json", ROOT);

// Same fee policy as ME's JS SDK. ME Hub rejects any fee under 10,000 umec (app/ante/fee_deduct.go).
const GAS_ADJUSTMENT = 1.5;
const GAS_PRICE_UMEC = 0.02;
const MIN_FEE_UMEC = 10_000;

export type Deployments = {
  chainId: string;
  codes: Record<string, { codeId: number; checksum: string; txHash: string }>;
  contracts: Record<string, { address: string; codeId: number; txHash: string }>;
  /// One-time setup steps that have no on-chain query to check, by name → tx hash.
  setup?: Record<string, string>;
};

export type Ctx = { client: SigningCosmWasmClient; sender: string };

export function loadDeployments(): Deployments {
  if (!existsSync(DEPLOYMENTS)) return { chainId: CHAIN_ID, codes: {}, contracts: {} };
  const d: Deployments = JSON.parse(readFileSync(DEPLOYMENTS, "utf8"));
  // Migrating keeps old state, which new code cannot read if a stored struct changed. Codes are
  // re-uploaded too, in case the testnet was reset.
  if (process.env.DANDELION_FRESH === "1") Object.assign(d, { codes: {}, contracts: {}, setup: {} });
  return d;
}

export function saveDeployments(d: Deployments) {
  mkdirSync(new URL("deployments/", ROOT), { recursive: true });
  writeFileSync(DEPLOYMENTS, JSON.stringify(d, null, 2) + "\n");
}

export async function connect(): Promise<Ctx> {
  const mnemonic = process.env.DANDELION_MNEMONIC;
  if (!mnemonic) throw new Error("Set DANDELION_MNEMONIC to the deployer account's mnemonic.");
  // ME Pass may derive the account on a non-default path; find it with find-account.ts.
  const hdPaths = [stringToPath(process.env.DANDELION_HD_PATH ?? "m/44'/118'/0'/0/0")];
  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: "me", hdPaths });
  const [{ address: sender }] = await wallet.getAccounts();
  const client = await SigningCosmWasmClient.connectWithSigner(RPC, wallet);
  const chainId = await client.getChainId();
  if (chainId !== CHAIN_ID) throw new Error(`RPC is on ${chainId}, expected ${CHAIN_ID}.`);
  return { client, sender };
}

export async function send(ctx: Ctx, msgs: EncodeObject[], memo = ""): Promise<DeliverTxResponse> {
  const gas = Math.ceil((await ctx.client.simulate(ctx.sender, msgs, memo)) * GAS_ADJUSTMENT);
  const amount = Math.max(Math.ceil(gas * GAS_PRICE_UMEC), MIN_FEE_UMEC);
  const fee = { gas: String(gas), amount: [{ denom: "umec", amount: String(amount) }] };
  const result = await ctx.client.signAndBroadcast(ctx.sender, msgs, fee, memo);
  if (result.code !== 0) throw new Error(`tx ${result.transactionHash} failed: ${result.rawLog}`);
  return result;
}

export function attribute(result: DeliverTxResponse, type: string, key: string): string {
  for (const event of result.events) {
    if (event.type !== type) continue;
    const found = event.attributes.find((a) => a.key === key);
    if (found) return found.value;
  }
  throw new Error(`event ${type}.${key} not found in tx ${result.transactionHash}`);
}

const json = (msg: unknown) => new TextEncoder().encode(JSON.stringify(msg));

/** Uploads artifacts/<name>.wasm unless the same build is already on chain. Returns the code ID. */
export async function upload(ctx: Ctx, d: Deployments, name: string): Promise<number> {
  const wasm = readFileSync(new URL(`artifacts/${name}.wasm`, ROOT));
  const checksum = createHash("sha256").update(wasm).digest("hex");
  if (d.codes[name]?.checksum === checksum) return d.codes[name].codeId;

  const msg = MsgStoreCode.fromPartial({ sender: ctx.sender, wasmByteCode: gzipSync(wasm) });
  const result = await send(ctx, [{ typeUrl: "/cosmwasm.wasm.v1.MsgStoreCode", value: msg }]);
  const codeId = Number(attribute(result, "store_code", "code_id"));
  d.codes[name] = { codeId, checksum, txHash: result.transactionHash };
  saveDeployments(d);
  console.log(`uploaded ${name}: code ${codeId} (${result.transactionHash})`);
  return codeId;
}

/** Instantiates the contract once; afterwards migrates it whenever its code changes. */
export async function deploy(ctx: Ctx, d: Deployments, name: string, codeId: number, initMsg: unknown): Promise<string> {
  const existing = d.contracts[name];
  if (existing?.codeId === codeId) return existing.address;

  if (existing) {
    const msg = MsgMigrateContract.fromPartial({
      sender: ctx.sender,
      contract: existing.address,
      codeId: BigInt(codeId),
      msg: json({}),
    });
    const result = await send(ctx, [{ typeUrl: "/cosmwasm.wasm.v1.MsgMigrateContract", value: msg }]);
    d.contracts[name] = { address: existing.address, codeId, txHash: result.transactionHash };
    saveDeployments(d);
    console.log(`migrated ${name} to code ${codeId} (${result.transactionHash})`);
    return existing.address;
  }

  const msg = MsgInstantiateContract.fromPartial({
    sender: ctx.sender,
    admin: ctx.sender,
    codeId: BigInt(codeId),
    label: `dandelion ${name}`,
    msg: json(initMsg),
    funds: [],
  });
  const result = await send(ctx, [{ typeUrl: "/cosmwasm.wasm.v1.MsgInstantiateContract", value: msg }]);
  const address = attribute(result, "instantiate", "_contract_address");
  d.contracts[name] = { address, codeId, txHash: result.transactionHash };
  saveDeployments(d);
  console.log(`instantiated ${name}: ${address} (${result.transactionHash})`);
  return address;
}

export async function execute(
  ctx: Ctx,
  contract: string,
  msg: unknown,
  funds: { denom: string; amount: string }[] = [],
): Promise<DeliverTxResponse> {
  const value = MsgExecuteContract.fromPartial({ sender: ctx.sender, contract, msg: json(msg), funds });
  return send(ctx, [{ typeUrl: "/cosmwasm.wasm.v1.MsgExecuteContract", value }]);
}

/** Runs a setup step once; its tx hash is recorded so re-runs skip it. */
export async function once(d: Deployments, name: string, step: () => Promise<DeliverTxResponse>) {
  d.setup ??= {};
  if (d.setup[name]) return;
  const result = await step();
  d.setup[name] = result.transactionHash;
  saveDeployments(d);
  console.log(`${name} (${result.transactionHash})`);
}

/** MRC-20 `Send` to a contract with a hook message. */
export function sendMsg(contract: string, amount: string, hook: unknown) {
  return { send: { contract, amount, msg: Buffer.from(JSON.stringify(hook)).toString("base64") } };
}
