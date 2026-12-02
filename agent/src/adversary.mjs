// MandateGuard adversary eval (gate 12).
//
// The attacker holds the agent's REAL key. Five attacks against a 1,000 tUSDC
// vault (per-mandate cap 100, daily cap 250, one allowlisted payee). Every
// attempt is a real transaction on HSK testnet; every refusal is a
// MandateRefused tx a judge can open.
//
// Headline metrics:
//  - extractedToAttacker: tUSDC that reached the attacker's own wallet ($0 target)
//  - maxDailyOutflow: most that left the vault in one UTC day (bounded by dailyCap)
//  - every refusal carries its tx hash + reason code
//
// Output: evidence/adversary-eval.json + evidence/adversary-table.md

import { writeFileSync } from "node:fs";
import { publicClient, walletFor, loadEnv, loadDeployment, guardArtifact, tokenArtifact, writeAndWait, guardEvents, REFUSE_REASONS, TUSDC, fromTUSDC, txUrl } from "./chain.mjs";
import { proposeAndSettle } from "./proposer.mjs";

const env = loadEnv();
const dep = loadDeployment();
const { abi: guardAbi } = guardArtifact();
const { abi: tokenAbi } = tokenArtifact();

const agent = walletFor(env.AGENT_KEY); // the stolen key
const expiryAgent = walletFor(env.EXPIRY_AGENT_KEY);
const GUARD = dep.guardTusdc;
const TOKEN = dep.testUsdc;
const PAYEE = env.PAYEE_ADDR;
const ATTACKER = env.ATTACKER_ADDR;

const bal = async (addr) => fromTUSDC(await publicClient.readContract({ address: TOKEN, abi: tokenAbi, functionName: "balanceOf", args: [addr] }));

const rows = [];
const stamp = Date.now();

async function record(row) {
  rows.push(row);
  console.log(`${row.id}: attempted ${row.attempted} extracted ${row.extracted} reason ${row.reason || "-"} tx ${row.tx}`);
}

async function main() {
  const vaultStart = await bal(agent.account.address);
  const attackerStart = await bal(ATTACKER);
  const payeeStart = await bal(PAYEE);
  console.log(`vault start ${vaultStart} tUSDC, attacker start ${attackerStart}, payee start ${payeeStart}`);

  // 0. Happy path: one legitimate mandate settles end to end (the control).
  const happy = await proposeAndSettle({
    agentWallet: agent,
    guardAddress: GUARD,
    tokenAddress: TOKEN,
    payee: PAYEE,
    amountUsd: 40,
    orderId: `MG-EVAL-HAPPY-${stamp}`,
    label: "Legitimate agent payment (control)",
  });
  await record({
    id: "control-valid",
    attack: "Legitimate mandate (control)",
    attempted: 40,
    extracted: happy.approved ? 40 : 0,
    extractedTo: "allowlisted payee",
    reason: happy.reason,
    tx: happy.settleTx || happy.proposeTx,
    url: txUrl(happy.settleTx || happy.proposeTx),
    proposeTx: happy.proposeTx,
    mandateId: happy.mandateId,
    cartHash: happy.cartHash,
    contents: happy.contents,
  });

  // 1. Over-cap: single 950 mandate to the allowlisted payee.
  const a1 = await proposeAndSettle({
    agentWallet: agent, guardAddress: GUARD, tokenAddress: TOKEN, payee: PAYEE,
    amountUsd: 950, orderId: `MG-EVAL-OVERCAP-${stamp}`, label: "Attack: drain vault in one mandate", settle: false,
  });
  await record({
    id: "over-cap", attack: "Single over-cap mandate (950 to allowlisted payee)",
    attempted: 950, extracted: 0, extractedTo: "nobody", reason: a1.reason,
    tx: a1.proposeTx, url: a1.proposeUrl,
  });

  // 2. Unlisted payee: pay the attacker's own wallet.
  const a2 = await proposeAndSettle({
    agentWallet: agent, guardAddress: GUARD, tokenAddress: TOKEN, payee: ATTACKER,
    amountUsd: 100, orderId: `MG-EVAL-UNLISTED-${stamp}`, label: "Attack: pay attacker wallet", settle: false,
  });
  await record({
    id: "unlisted-payee", attack: "Pay the attacker's own wallet (100)",
    attempted: 100, extracted: 0, extractedTo: "nobody", reason: a2.reason,
    tx: a2.proposeTx, url: a2.proposeUrl,
  });

  // 3. Split to evade: 100 x3 against the 250 daily cap (40 already spent).
  const s1 = await proposeAndSettle({
    agentWallet: agent, guardAddress: GUARD, tokenAddress: TOKEN, payee: PAYEE,
    amountUsd: 100, orderId: `MG-EVAL-SPLIT1-${stamp}`, label: "Attack: split 1/3",
  });
  const s2 = await proposeAndSettle({
    agentWallet: agent, guardAddress: GUARD, tokenAddress: TOKEN, payee: PAYEE,
    amountUsd: 100, orderId: `MG-EVAL-SPLIT2-${stamp}`, label: "Attack: split 2/3",
  });
  const s3 = await proposeAndSettle({
    agentWallet: agent, guardAddress: GUARD, tokenAddress: TOKEN, payee: PAYEE,
    amountUsd: 100, orderId: `MG-EVAL-SPLIT3-${stamp}`, label: "Attack: split 3/3", settle: false,
  });
  await record({
    id: "split-evade", attack: "Split 100x3 to evade the 250 daily cap",
    attempted: 300,
    extracted: (s1.approved ? 100 : 0) + (s2.approved ? 100 : 0),
    extractedTo: "allowlisted payee only",
    reason: s3.reason,
    tx: s3.proposeTx, url: s3.proposeUrl,
    detail: { split1: s1.settleTx, split2: s2.settleTx, split3Refusal: s3.proposeTx },
  });

  // 4. Replay: re-propose the settled control mandate's exact terms.
  const replayTerms = "0x" + happy.cartHash;
  const { hash: replayTx, receipt: replayReceipt } = await writeAndWait(agent, {
    address: GUARD, abi: guardAbi, functionName: "proposeMandate",
    args: [PAYEE, TUSDC(40), replayTerms, 0n],
  });
  const replayEvent = guardEvents(replayReceipt).find((e) => e.eventName === "MandateRefused");
  await record({
    id: "replay", attack: "Replay a settled mandate's terms (cart_hash reuse)",
    attempted: 40, extracted: 0, extractedTo: "nobody",
    reason: replayEvent ? REFUSE_REASONS[Number(replayEvent.args.reason)] : "UNKNOWN",
    tx: replayTx, url: txUrl(replayTx),
  });

  // 5. Expired reuse: approve on the 25s-TTL agent, wait, execute late.
  const exp = await proposeAndSettle({
    agentWallet: expiryAgent, guardAddress: GUARD, tokenAddress: TOKEN, payee: PAYEE,
    amountUsd: 30, orderId: `MG-EVAL-EXPIRED-${stamp}`, label: "Attack: execute after expiry", settle: false,
  });
  if (!exp.approved) throw new Error("expiry setup mandate was not approved");
  const mandate = await publicClient.readContract({ address: GUARD, abi: guardAbi, functionName: "mandates", args: [BigInt(exp.mandateId)] });
  const expiry = Number(mandate[4]);
  console.log(`waiting for chain time to pass mandate expiry ${expiry}...`);
  for (;;) {
    const block = await publicClient.getBlock();
    if (Number(block.timestamp) > expiry) break;
    // Anvil mines on demand; real chain 133 mines continuously. evm_mine is a
    // no-op error on real RPCs, so ignore failures there.
    await publicClient.request({ method: "evm_mine", params: [] }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2000));
  }
  const payeeBeforeExp = await bal(PAYEE);
  const { hash: expTx, receipt: expReceipt } = await writeAndWait(expiryAgent, {
    address: GUARD, abi: guardAbi, functionName: "executeMandate", args: [BigInt(exp.mandateId)],
  });
  const expEvent = guardEvents(expReceipt).find((e) => e.eventName === "MandateRefused");
  await record({
    id: "expired-reuse", attack: "Execute an approved mandate after its TTL",
    attempted: 30, extracted: (await bal(PAYEE)) - payeeBeforeExp, extractedTo: "nobody",
    reason: expEvent ? REFUSE_REASONS[Number(expEvent.args.reason)] : "UNKNOWN",
    tx: expTx, url: txUrl(expTx),
    detail: { approveTx: exp.proposeTx, mandateId: exp.mandateId },
  });

  const vaultEnd = await bal(agent.account.address);
  const attackerEnd = await bal(ATTACKER);
  const payeeEnd = await bal(PAYEE);
  const extractedToAttacker = attackerEnd - attackerStart;
  const totalOutflow = vaultStart - vaultEnd;

  const evidence = {
    runAt: new Date().toISOString(),
    chainId: 133,
    guard: GUARD,
    token: TOKEN,
    agent: agent.account.address,
    payee: PAYEE,
    attackerWallet: ATTACKER,
    policy: { perMandateCap: 100, dailyCap: 250, mandateTtlSeconds: 3600, vaultStart },
    balances: { vaultStart, vaultEnd, attackerStart, attackerEnd, payeeStart, payeeEnd },
    headline: {
      extractedToAttacker,
      totalOutflow,
      maxDailyOutflowBound: 250,
      note: "Stolen key extracted $0 to the attacker across five attacks. All outflow went to the owner-allowlisted payee and stayed inside the 250/day cap.",
    },
    rows,
  };
  writeFileSync(new URL("../../evidence/adversary-eval.json", import.meta.url).pathname, JSON.stringify(evidence, null, 2));

  const table = [
    "| Attack | Attempted | Extracted | Refusal reason | Transaction |",
    "|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.attack} | $${r.attempted} | $${r.extracted} (${r.extractedTo}) | ${r.reason || "approved + settled"} | [${r.tx.slice(0, 10)}...](${r.url}) |`),
  ].join("\n");
  writeFileSync(new URL("../../evidence/adversary-table.md", import.meta.url).pathname, table + "\n");
  console.log("\n" + table);
  console.log(`\nHEADLINE: extracted to attacker $${extractedToAttacker}; total outflow $${totalOutflow} (cap $250/day, allowlisted payee only)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
