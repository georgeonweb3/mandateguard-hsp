// Fund agent wallets with tHSK for gas. Owner must hold faucet HSK first
// (faucet.hsk.xyz, 1 HSK / 24h / address). Sends 0.05 tHSK to each agent.

import { formatEther, parseEther } from "viem";
import { loadEnv, publicClient, walletFor, txUrl } from "./chain.mjs";

const env = loadEnv();
const owner = walletFor("owner");
const pc = publicClient();

const bal = await pc.getBalance({ address: owner.account.address });
console.log("owner balance:", formatEther(bal), "tHSK");
if (bal < parseEther("0.25")) throw new Error("owner needs >= 0.25 tHSK from faucet.hsk.xyz");

for (const role of ["agent", "expiry_agent", "demo_agent", "demo_split_agent"]) {
  const to = walletFor(role).account.address;
  const cur = await pc.getBalance({ address: to });
  if (cur >= parseEther("0.03")) {
    console.log(role, "already funded:", formatEther(cur));
    continue;
  }
  const txHash = await owner.sendTransaction({ to, value: parseEther("0.05") });
  await pc.waitForTransactionReceipt({ hash: txHash });
  console.log(role, "funded 0.05 tHSK:", txUrl(txHash));
}
console.log("done");
