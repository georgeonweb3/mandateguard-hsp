// Fund agent wallets with tHSK for gas. The faucet drip is 0.1 HSK per
// address (verified on explorer 2026-12-02), so agents are faucet-funded
// directly where possible; the owner only tops up shortfalls and must keep
// a reserve for deploys + policy setup.

import { formatEther, parseEther } from "viem";
import { loadEnv, publicClient, walletFor, txUrl } from "./chain.mjs";

const env = loadEnv();
const owner = walletFor(env.OWNER_KEY);
const pc = publicClient;

const bal = await pc.getBalance({ address: owner.account.address });
console.log("owner balance:", formatEther(bal), "tHSK");

const ROLE_KEYS = {
  agent: env.AGENT_KEY,
  expiry_agent: env.EXPIRY_AGENT_KEY,
  demo_agent: env.DEMO_AGENT_KEY,
  demo_split_agent: env.DEMO_SPLIT_AGENT_KEY,
};

const TOPUP = parseEther("0.02");
const RESERVE = parseEther("0.03");
const needy = [];
for (const role of ["agent", "expiry_agent", "demo_agent", "demo_split_agent"]) {
  const to = walletFor(ROLE_KEYS[role]).account.address;
  const cur = await pc.getBalance({ address: to });
  console.log(role, "balance:", formatEther(cur));
  if (cur < parseEther("0.03")) needy.push({ role, to });
}
if (needy.length && bal < TOPUP * BigInt(needy.length) + RESERVE) {
  throw new Error(
    `owner ${formatEther(bal)} tHSK cannot cover ${needy.length} top-ups + reserve; faucet-fund agent addresses directly at faucet.hsk.xyz`
  );
}
for (const { role, to } of needy) {
  const txHash = await owner.client.sendTransaction({ account: owner.account, to, value: TOPUP });
  await pc.waitForTransactionReceipt({ hash: txHash });
  console.log(role, "funded 0.02 tHSK:", txUrl(txHash));
}
console.log("done");
