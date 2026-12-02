// Inject live config + eval rows into demo/index.html -> demo/dist/index.html
// Run after deploy + adversary eval on chain 133.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { loadEnv, loadDeployment } from "../agent/src/chain.mjs";

const env = loadEnv();
const dep = loadDeployment();
const evalJson = JSON.parse(readFileSync(new URL("../evidence/adversary-eval.json", import.meta.url).pathname, "utf8"));

const config = {
  rpc: "https://testnet.hsk.xyz",
  explorer: "https://testnet-explorer.hskchain.net",
  guard: dep.guardTusdc,
  guardHsp: dep.guardHspUsdc,
  token: dep.testUsdc,
  hspUsdc: dep.hspTestnetUsdc,
  payee: env.PAYEE_ADDR,
  attacker: env.ATTACKER_ADDR,
  // Testnet-only demo keys. The demo vaults are capped by policy; these keys
  // control nothing of value and exist so judges need no wallet.
  demoKey: env.DEMO_AGENT_KEY,
  splitKey: env.DEMO_SPLIT_AGENT_KEY,
};

const html = readFileSync(new URL("./index.html", import.meta.url).pathname, "utf8")
  .replace("__CONFIG__", JSON.stringify(config))
  .replace("__EVAL__", JSON.stringify({ rows: evalJson.rows, headline: evalJson.headline }));

mkdirSync(new URL("./dist/", import.meta.url).pathname, { recursive: true });
writeFileSync(new URL("./dist/index.html", import.meta.url).pathname, html);
console.log("wrote demo/dist/index.html");
