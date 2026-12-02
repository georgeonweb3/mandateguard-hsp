// Deploy MandateGuard to HSK testnet (chain 133) and set up the eval/demo state.
//
// Two guard instances:
//  - guardTusdc: settlement token = freshly deployed TestUSDC (EIP-3009 capable).
//    Carries the adversary eval and the demo, where balances are controllable.
//  - guardHsp: settlement token = the real HSP testnet USDC
//    (0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6). Carries live mandate
//    approvals/refusals against the production HSP token; settlement executes
//    the moment the agent holds testnet USDC.
//
// Policies:
//  - agent:         per-mandate cap 100, daily cap 250, TTL 3600 (eval vault 1,000)
//  - expiry_agent:  per-mandate cap 100, daily cap 250, TTL 25s (expiry attack)
//  - demo_agent:    per-mandate cap 100, daily cap 100000, TTL 3600 (demo page)
//  - demo_split_agent: per-mandate cap 100, daily cap 250, TTL 3600 (demo split)
//
// Output: evidence/deployment.json

import { writeFileSync, mkdirSync } from "node:fs";
import { publicClient, walletFor, loadEnv, guardArtifact, tokenArtifact, writeAndWait, TUSDC, txUrl, addrUrl } from "./chain.mjs";
import { HSP_TESTNET } from "./hsp.mjs";

const env = loadEnv();
const owner = walletFor(env.OWNER_KEY);
const agent = walletFor(env.AGENT_KEY);
const expiryAgent = walletFor(env.EXPIRY_AGENT_KEY);
const demoAgent = walletFor(env.DEMO_AGENT_KEY);
const demoSplitAgent = walletFor(env.DEMO_SPLIT_AGENT_KEY);

const { abi: guardAbi, bytecode: guardBytecode } = guardArtifact();
const { abi: tokenAbi, bytecode: tokenBytecode } = tokenArtifact();

async function deploy(wallet, abi, bytecode, args = []) {
  const hash = await wallet.client.deployContract({ abi, bytecode, args });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { address: receipt.contractAddress, hash };
}

async function main() {
  const chainId = await publicClient.getChainId();
  console.log("chainId", chainId);
  const bal = await publicClient.getBalance({ address: owner.account.address });
  console.log("owner", owner.account.address, "balance", bal.toString());
  if (bal === 0n) throw new Error("owner has no tHSK: fund from https://faucet.hsk.xyz first");

  const token = await deploy(owner, tokenAbi, tokenBytecode);
  console.log("TestUSDC", token.address, txUrl(token.hash));

  const guardT = await deploy(owner, guardAbi, guardBytecode, [token.address, owner.account.address]);
  console.log("MandateGuard(tUSDC)", guardT.address, txUrl(guardT.hash));

  const guardH = await deploy(owner, guardAbi, guardBytecode, [HSP_TESTNET.usdc, owner.account.address]);
  console.log("MandateGuard(HSP USDC)", guardH.address, txUrl(guardH.hash));

  const setupTxs = [];
  const setup = async (wallet, address, abi, functionName, args, label) => {
    const { hash } = await writeAndWait(wallet, { address, abi, functionName, args });
    setupTxs.push({ label, hash, url: txUrl(hash) });
    console.log(label, txUrl(hash));
  };

  // Policies on the tUSDC guard
  await setup(owner, guardT.address, guardAbi, "registerAgent", [agent.account.address, TUSDC(100), TUSDC(250), 3600n], "register agent (100/250/3600)");
  await setup(owner, guardT.address, guardAbi, "setPayeeAllowed", [agent.account.address, env.PAYEE_ADDR, true], "allowlist payee for agent");
  await setup(owner, guardT.address, guardAbi, "registerAgent", [expiryAgent.account.address, TUSDC(100), TUSDC(250), 25n], "register expiry_agent (TTL 25s)");
  await setup(owner, guardT.address, guardAbi, "setPayeeAllowed", [expiryAgent.account.address, env.PAYEE_ADDR, true], "allowlist payee for expiry_agent");
  await setup(owner, guardT.address, guardAbi, "registerAgent", [demoAgent.account.address, TUSDC(100), TUSDC(100000), 3600n], "register demo_agent");
  await setup(owner, guardT.address, guardAbi, "setPayeeAllowed", [demoAgent.account.address, env.PAYEE_ADDR, true], "allowlist payee for demo_agent");
  await setup(owner, guardT.address, guardAbi, "registerAgent", [demoSplitAgent.account.address, TUSDC(100), TUSDC(250), 3600n], "register demo_split_agent");
  await setup(owner, guardT.address, guardAbi, "setPayeeAllowed", [demoSplitAgent.account.address, env.PAYEE_ADDR, true], "allowlist payee for demo_split_agent");

  // Fund vaults
  await setup(owner, token.address, tokenAbi, "mint", [agent.account.address, TUSDC(1000)], "mint 1000 tUSDC to agent vault");
  await setup(owner, token.address, tokenAbi, "mint", [expiryAgent.account.address, TUSDC(1000)], "mint 1000 tUSDC to expiry_agent");
  await setup(owner, token.address, tokenAbi, "mint", [demoAgent.account.address, TUSDC(100000)], "mint 100000 tUSDC to demo_agent");
  await setup(owner, token.address, tokenAbi, "mint", [demoSplitAgent.account.address, TUSDC(1000)], "mint 1000 tUSDC to demo_split_agent");

  // transferFrom path approvals (EIP-3009 path needs none)
  await setup(agent, token.address, tokenAbi, "approve", [guardT.address, TUSDC(1000000)], "agent approves guard");
  await setup(expiryAgent, token.address, tokenAbi, "approve", [guardT.address, TUSDC(1000000)], "expiry_agent approves guard");

  // Policy on the real HSP USDC guard (same agent + payee)
  await setup(owner, guardH.address, guardAbi, "registerAgent", [agent.account.address, TUSDC(100), TUSDC(250), 3600n], "register agent on HSP-USDC guard");
  await setup(owner, guardH.address, guardAbi, "setPayeeAllowed", [agent.account.address, env.PAYEE_ADDR, true], "allowlist payee on HSP-USDC guard");

  const deployment = {
    chainId,
    deployedAt: new Date().toISOString(),
    owner: owner.account.address,
    testUsdc: token.address,
    guardTusdc: guardT.address,
    guardHspUsdc: guardH.address,
    hspTestnetUsdc: HSP_TESTNET.usdc,
    deployTxs: { testUsdc: token.hash, guardTusdc: guardT.hash, guardHspUsdc: guardH.hash },
    setupTxs,
    explorer: {
      testUsdc: addrUrl(token.address),
      guardTusdc: addrUrl(guardT.address),
      guardHspUsdc: addrUrl(guardH.address),
    },
  };
  mkdirSync(new URL("../../evidence/", import.meta.url).pathname, { recursive: true });
  writeFileSync(new URL("../../evidence/deployment.json", import.meta.url).pathname, JSON.stringify(deployment, null, 2));
  console.log("wrote evidence/deployment.json");
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
