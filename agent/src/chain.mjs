// Chain wiring for MandateGuard on HSK Chain (testnet 133 default).
// ABIs and bytecode are read from the Foundry build output so the agent can
// never drift from the deployed contracts.

import { readFileSync, existsSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseEventLogs } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const RPC = process.env.HSK_RPC || "https://testnet.hsk.xyz";
export const EXPLORER = process.env.HSK_EXPLORER || "https://testnet-explorer.hskchain.net";

export const hskTestnet = {
  id: 133,
  name: "HSK Chain Testnet",
  nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
  blockExplorers: { default: { name: "HSK Testnet Explorer", url: EXPLORER } },
};

const OUT = new URL("../../contracts/out/", import.meta.url).pathname;

export function artifact(name) {
  const path = `${OUT}${name}.sol/${name}.json`;
  const json = JSON.parse(readFileSync(path, "utf8"));
  return { abi: json.abi, bytecode: json.bytecode.object };
}

export const guardArtifact = () => artifact("MandateGuard");
export const tokenArtifact = () => artifact("TestUSDC");

export const publicClient = createPublicClient({ chain: hskTestnet, transport: http(RPC) });

export function walletFor(privateKey) {
  const account = privateKeyToAccount(privateKey);
  return { account, client: createWalletClient({ account, chain: hskTestnet, transport: http(RPC) }) };
}

export function loadEnv() {
  const path = new URL("../../.env", import.meta.url).pathname;
  const env = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim();
  }
  return env;
}

export function loadDeployment() {
  const path = new URL("../../evidence/deployment.json", import.meta.url).pathname;
  if (!existsSync(path)) throw new Error("evidence/deployment.json missing: run deploy first");
  return JSON.parse(readFileSync(path, "utf8"));
}

export async function writeAndWait(wallet, { address, abi, functionName, args }) {
  const hash = await wallet.client.writeContract({ address, abi, functionName, args });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { hash, receipt };
}

export function guardEvents(receipt) {
  const { abi } = guardArtifact();
  return parseEventLogs({ abi, logs: receipt.logs });
}

export const REFUSE_REASONS = [
  "NONE",
  "PER_MANDATE_CAP",
  "DAILY_CAP",
  "PAYEE_NOT_ALLOWLISTED",
  "MANDATE_EXPIRED",
  "REPLAY",
  "AGENT_FROZEN",
  "PRICE_OFF_MARKET",
  "STALE_PRICE",
  "UNKNOWN_AGENT",
];

export function txUrl(hash) {
  return `${EXPLORER}/tx/${hash}`;
}

export function addrUrl(addr) {
  return `${EXPLORER}/address/${addr}`;
}

export const TUSDC = (n) => BigInt(Math.round(n * 1e6));
export const fromTUSDC = (v) => Number(v) / 1e6;
