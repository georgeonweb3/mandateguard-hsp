// Live HSP-USDC guard activity on HSK testnet (chain 133).
//
// Runs mandates against the REAL HSP testnet USDC
// (0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6, EIP-3009):
//  1. Read token metadata + agent balance.
//  2. Propose a valid 25 USDC mandate -> MandateApproved on the HSP-USDC guard.
//  3. Propose an over-cap 950 USDC mandate -> MandateRefused(PER_MANDATE_CAP).
//  4. Try to obtain testnet USDC (simulate a public mint; record the result).
//  5. If the agent holds >= 25 USDC, settle the approved mandate via EIP-3009
//     against the real token.
//  6. Gateway: create an HSP QA order if merchant credentials exist in env;
//     otherwise record the onboarding state and write the registration payload
//     that HSP operations needs (org info + ES256K public key).
//
// Output: evidence/hsp-live.json (+ evidence/hsp-registration.json)

import { writeFileSync } from "node:fs";
import { generatePrivateKey } from "viem/accounts";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { publicClient, walletFor, loadEnv, loadDeployment, guardArtifact, writeAndWait, guardEvents, REFUSE_REASONS, TUSDC, fromTUSDC, txUrl } from "./chain.mjs";
import { buildCartContents, cartHashOf, createHspOrder, HSP_TESTNET } from "./hsp.mjs";

const env = loadEnv();
const dep = loadDeployment();
const agent = walletFor(env.AGENT_KEY);
const { abi: guardAbi } = guardArtifact();
const GUARD = dep.guardHspUsdc;
const USDC = HSP_TESTNET.usdc;
const PAYEE = env.PAYEE_ADDR;

const ERC20_ABI = [
  { type: "function", name: "name", inputs: [], outputs: [{ type: "string" }], stateMutability: "view" },
  { type: "function", name: "symbol", inputs: [], outputs: [{ type: "string" }], stateMutability: "view" },
  { type: "function", name: "decimals", inputs: [], outputs: [{ type: "uint8" }], stateMutability: "view" },
  { type: "function", name: "balanceOf", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "DOMAIN_SEPARATOR", inputs: [], outputs: [{ type: "bytes32" }], stateMutability: "view" },
  { type: "function", name: "version", inputs: [], outputs: [{ type: "string" }], stateMutability: "view" },
  { type: "function", name: "mint", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }], stateMutability: "nonpayable" },
];

const read = (functionName, args = []) => publicClient.readContract({ address: USDC, abi: ERC20_ABI, functionName, args }).catch(() => null);

async function propose(amountUsd, orderId, label) {
  const contents = buildCartContents({ orderId, payTo: PAYEE, amountUsd: Number(amountUsd).toFixed(2), label, token: USDC });
  const cartHash = cartHashOf(contents);
  const { hash, receipt } = await writeAndWait(agent, {
    address: GUARD, abi: guardAbi, functionName: "proposeMandate",
    args: [PAYEE, TUSDC(amountUsd), "0x" + cartHash, 0n],
  });
  const events = guardEvents(receipt);
  const approved = events.find((e) => e.eventName === "MandateApproved");
  const refused = events.find((e) => e.eventName === "MandateRefused");
  return {
    approved: !!approved,
    mandateId: approved ? approved.args.mandateId.toString() : null,
    reason: refused ? REFUSE_REASONS[Number(refused.args.reason)] : null,
    tx: hash, url: txUrl(hash), contents, cartHash,
  };
}

async function main() {
  const out = { runAt: new Date().toISOString(), guard: GUARD, usdc: USDC };
  out.token = {
    name: await read("name"),
    symbol: await read("symbol"),
    decimals: await read("decimals"),
    version: await read("version"),
    domainSeparator: await read("DOMAIN_SEPARATOR"),
  };
  out.agentBalanceBefore = fromTUSDC((await read("balanceOf", [agent.account.address])) ?? 0n);
  console.log("HSP USDC:", out.token, "agent balance:", out.agentBalanceBefore);

  const stamp = Date.now();
  out.validMandate = await propose(25, `MG-HSP-VALID-${stamp}`, "HSP testnet USDC mandate, valid");
  console.log("valid mandate:", out.validMandate.approved, out.validMandate.tx);
  out.overCapMandate = await propose(950, `MG-HSP-OVERCAP-${stamp}`, "HSP testnet USDC mandate, over cap");
  console.log("over-cap mandate:", out.overCapMandate.reason, out.overCapMandate.tx);

  // Try to obtain testnet USDC: simulate a public mint first.
  try {
    await publicClient.simulateContract({ address: USDC, abi: ERC20_ABI, functionName: "mint", args: [agent.account.address, TUSDC(100)], account: agent.account });
    const { hash } = await writeAndWait(agent, { address: USDC, abi: ERC20_ABI, functionName: "mint", args: [agent.account.address, TUSDC(100)] });
    out.usdcAcquisition = { method: "public mint", tx: hash, url: txUrl(hash) };
  } catch (e) {
    out.usdcAcquisition = { method: "public mint", result: "not available", detail: String(e.message || e).slice(0, 300) };
  }
  out.agentBalanceAfter = fromTUSDC((await read("balanceOf", [agent.account.address])) ?? 0n);
  console.log("USDC acquisition:", out.usdcAcquisition, "balance:", out.agentBalanceAfter);

  // Settle the approved mandate via EIP-3009 if funded.
  if (out.validMandate.approved && out.agentBalanceAfter >= 25) {
    const now = Math.floor(Date.now() / 1000);
    const validAfter = BigInt(now - 60);
    const validBefore = BigInt(now + 600);
    const termsHash = "0x" + out.validMandate.cartHash;
    const signature = await agent.account.signTypedData({
      domain: { name: out.token.name, version: out.token.version || "2", chainId: 133, verifyingContract: USDC },
      types: {
        TransferWithAuthorization: [
          { name: "from", type: "address" }, { name: "to", type: "address" },
          { name: "value", type: "uint256" }, { name: "validAfter", type: "uint256" },
          { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
        ],
      },
      primaryType: "TransferWithAuthorization",
      message: { from: agent.account.address, to: PAYEE, value: TUSDC(25), validAfter, validBefore, nonce: termsHash },
    });
    const r = "0x" + signature.slice(2, 66);
    const s = "0x" + signature.slice(66, 130);
    const v = parseInt(signature.slice(130, 132), 16);
    const { hash, receipt } = await writeAndWait(agent, {
      address: GUARD, abi: guardAbi, functionName: "executeMandate3009",
      args: [BigInt(out.validMandate.mandateId), validAfter, validBefore, v, r, s],
    });
    const settled = guardEvents(receipt).find((e) => e.eventName === "MandateSettled");
    out.settlement = { tx: hash, url: txUrl(hash), settled: !!settled, payeeBalance: fromTUSDC((await read("balanceOf", [PAYEE])) ?? 0n) };
    console.log("settled on real HSP USDC:", out.settlement);
  } else {
    out.settlement = { settled: false, reason: out.validMandate.approved ? "agent holds no HSP testnet USDC yet" : "mandate not approved" };
  }

  // Gateway order (needs merchant onboarding credentials).
  const merchantKey = generatePrivateKey();
  const pub = secp256k1.getPublicKey(merchantKey.slice(2), false);
  const registration = {
    organization_name: "MandateGuard (HSK Horizon Hackathon)",
    email: "georgeterlumun3@gmail.com",
    description: "Agent payments with an on-chain mandate firewall for HSP",
    default_language: "en",
    service_rate: "0.0000",
    public_key_uncompressed_hex: Buffer.from(pub).toString("hex"),
    supported_chain_tokens: [{ network: "hashkey-testnet", chain_id: 133, token: "USDC", contract: USDC, decimals: 6, stablecoin: true, protocol: "EIP-3009" }],
    note: "Submit to HSP operations for an organization invite; then create an app in the merchant console for app_key/app_secret. Merchant private key held locally, never committed.",
  };
  writeFileSync(new URL("../../evidence/hsp-registration.json", import.meta.url).pathname, JSON.stringify(registration, null, 2));

  if (env.HSP_APP_KEY && env.HSP_APP_SECRET) {
    const contents = buildCartContents({ orderId: `MG-HSP-ORDER-${stamp}`, payTo: PAYEE, amountUsd: "25.00", label: "HSP gateway order via MandateGuard", token: USDC });
    out.gateway = await createHspOrder({ contents, merchantPrivateKeyHex: merchantKey, appKey: env.HSP_APP_KEY, appSecret: env.HSP_APP_SECRET });
  } else {
    out.gateway = {
      attempted: false,
      reason: "No merchant credentials: HSP onboarding requires an operations invite + console app creation (app_key/app_secret). Registration payload prepared in evidence/hsp-registration.json; gateway client implemented in agent/src/hsp.mjs (HMAC + ES256K JWT) and activates with credentials.",
    };
  }

  writeFileSync(new URL("../../evidence/hsp-live.json", import.meta.url).pathname, JSON.stringify(out, null, 2));
  console.log("wrote evidence/hsp-live.json");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
