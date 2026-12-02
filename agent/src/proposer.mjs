// MandateGuard Payment Agent (proposer).
//
// Flow per mandate:
//  1. The receiving agent issues HSP Cart Mandate terms (hsp.mjs).
//  2. The Payment Agent runs the tgp-guard risk gate (ALLOW / HOLD / BLOCK).
//  3. The agent proposes the mandate to MandateGuard with termsHash = cart_hash.
//     The contract, not the agent and not a prompt, decides.
//  4. On MandateApproved the agent signs an EIP-3009 TransferWithAuthorization
//     (HSP's USDC settlement protocol) and the guard settles it on-chain.
//  5. On MandateRefused nothing is signed and nothing moves; the refusal tx is
//     the record.
//
// The agent only proposes. MandateGuard.proposeMandate enforces the owner's
// policy deterministically. That is the safety boundary.

import { publicClient, walletFor, loadEnv, loadDeployment, guardArtifact, writeAndWait, guardEvents, REFUSE_REASONS, TUSDC, txUrl } from "./chain.mjs";
import { buildCartContents, cartHashOf } from "./hsp.mjs";

// tgp-guard verdict thresholds (from ~/workspace/scratch/tgp-guard/guard.mjs):
// quorum of 3 price sources; ALLOW within 0.5% spread, HOLD to 2%, BLOCK beyond;
// quoted price >1% off the median is BLOCK (off-market).
export function riskGate({ sources, quotedPrice }) {
  const good = sources.filter((s) => s.ok && Number.isFinite(s.price) && s.price > 0);
  if (good.length < 3) return { verdict: "HOLD", reason: `only ${good.length}/3 sources answered` };
  const prices = good.map((s) => s.price).sort((a, b) => a - b);
  const median = prices[1];
  const spreadPct = ((prices[2] - prices[0]) / median) * 100;
  if (spreadPct > 2) return { verdict: "BLOCK", reason: `sources disagree by ${spreadPct.toFixed(2)}%` };
  if (quotedPrice) {
    const devPct = (Math.abs(quotedPrice - median) / median) * 100;
    if (devPct > 1) return { verdict: "BLOCK", reason: `quoted ${devPct.toFixed(2)}% off median` };
  }
  if (spreadPct > 0.5) return { verdict: "HOLD", reason: `spread ${spreadPct.toFixed(2)}%` };
  return { verdict: "ALLOW", reason: `3/3 sources agree within ${spreadPct.toFixed(2)}%`, median };
}

const EIP3009_TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
};

async function tokenDomain(tokenAddress) {
  const abi = [
    { type: "function", name: "name", inputs: [], outputs: [{ type: "string" }], stateMutability: "view" },
    { type: "function", name: "version", inputs: [], outputs: [{ type: "string" }], stateMutability: "view" },
  ];
  const name = await publicClient.readContract({ address: tokenAddress, abi, functionName: "name" }).catch(() => "Test USDC");
  const version = await publicClient.readContract({ address: tokenAddress, abi, functionName: "version" }).catch(() => "2");
  return { name, version, chainId: 133, verifyingContract: tokenAddress };
}

/**
 * Propose one mandate. Returns { approved, mandateId, reason, proposeTx, settleTx, contents, cartHash }.
 */
export async function proposeAndSettle({ agentWallet, guardAddress, tokenAddress, payee, amountUsd, orderId, label, quotedPrice1e8 = 0n, settle = true, tokenForTerms = null }) {
  const { abi } = guardArtifact();
  const contents = buildCartContents({
    orderId,
    payTo: payee,
    amountUsd: Number(amountUsd).toFixed(2),
    label,
    token: tokenForTerms || tokenAddress,
  });
  const cartHash = cartHashOf(contents);
  const termsHash = "0x" + cartHash;
  const amount = TUSDC(Number(amountUsd));

  const { hash: proposeTx, receipt } = await writeAndWait(agentWallet, {
    address: guardAddress,
    abi,
    functionName: "proposeMandate",
    args: [payee, amount, termsHash, quotedPrice1e8],
  });
  const events = guardEvents(receipt);
  const refused = events.find((e) => e.eventName === "MandateRefused");
  const approved = events.find((e) => e.eventName === "MandateApproved");

  if (refused) {
    return {
      approved: false,
      mandateId: null,
      reason: REFUSE_REASONS[Number(refused.args.reason)],
      proposeTx,
      proposeUrl: txUrl(proposeTx),
      settleTx: null,
      contents,
      cartHash,
    };
  }
  if (!approved) throw new Error("no MandateApproved/MandateRefused event in receipt");
  const mandateId = approved.args.mandateId;

  let settleTx = null;
  if (settle) {
    const now = Math.floor(Date.now() / 1000);
    const validAfter = BigInt(now - 60);
    const validBefore = BigInt(now + 600);
    const domain = await tokenDomain(tokenAddress);
    const signature = await agentWallet.account.signTypedData({
      domain,
      types: EIP3009_TYPES,
      primaryType: "TransferWithAuthorization",
      message: { from: agentWallet.account.address, to: payee, value: amount, validAfter, validBefore, nonce: termsHash },
    });
    const r = "0x" + signature.slice(2, 66);
    const s = "0x" + signature.slice(66, 130);
    const v = parseInt(signature.slice(130, 132), 16);
    const { hash } = await writeAndWait(agentWallet, {
      address: guardAddress,
      abi,
      functionName: "executeMandate3009",
      args: [mandateId, validAfter, validBefore, v, r, s],
    });
    settleTx = hash;
  }

  return {
    approved: true,
    mandateId: mandateId.toString(),
    reason: null,
    proposeTx,
    proposeUrl: txUrl(proposeTx),
    settleTx,
    settleUrl: settleTx ? txUrl(settleTx) : null,
    contents,
    cartHash,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const env = loadEnv();
  const dep = loadDeployment();
  const agent = walletFor(env.AGENT_KEY);
  const result = await proposeAndSettle({
    agentWallet: agent,
    guardAddress: dep.guardTusdc,
    tokenAddress: dep.testUsdc,
    payee: env.PAYEE_ADDR,
    amountUsd: 40,
    orderId: `MG-DEMO-${Date.now()}`,
    label: "Agent data service, one mandate",
  });
  console.log(JSON.stringify(result, null, 2));
}
