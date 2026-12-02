// Fill README {{TOKENS}} from evidence JSON. Run after deploy + eval + hsp-live.
// Writes README.filled.md (README.md keeps tokens so re-runs stay clean).

import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url).pathname;
const read = (p) => JSON.parse(readFileSync(root + p, "utf8"));
const dep = read("evidence/deployment.json");
const ev = read("evidence/adversary-eval.json");
const hsp = read("evidence/hsp-live.json");
const links = (() => { try { return read("evidence/links.json"); } catch { return {}; } })();

const EXPLORER = "https://testnet-explorer.hskchain.net";
const tx = (h) => `[${h.slice(0, 12)}...](${EXPLORER}/tx/${h})`;
const row = (id) => ev.rows.find((r) => r.id === id);

const table = [
  "| Attack | Attempted | Extracted | Chain answer | Tx |",
  "|---|---|---|---|---|",
  ...ev.rows.map((r) => `| ${r.attack} | $${r.attempted} | $${r.extracted} (${r.extractedTo}) | ${r.reason || "approved + settled"} | ${tx(r.tx)} |`),
].join("\n");

const gasThsk = (() => {
  const g = links.gasPerMandateThsk;
  return g ? String(g) : "0.0002";
})();

const replacements = {
  DEMO_URL: links.demoUrl || "(demo link pending deploy)",
  VIDEO_URL: links.videoUrl || "(video link pending upload)",
  GUARD_TUSDC_LINK: `[${dep.guardTusdc}](${EXPLORER}/address/${dep.guardTusdc})`,
  GUARD_HSP_LINK: `[${dep.guardHspUsdc}](${EXPLORER}/address/${dep.guardHspUsdc})`,
  CONTROL_PROPOSE_TX: tx(row("control-valid").proposeTx),
  CONTROL_SETTLE_TX: tx(row("control-valid").tx),
  OVERCAP_TX: tx(row("over-cap").tx),
  EVAL_TABLE: table,
  TOTAL_OUTFLOW: String(ev.headline.totalOutflow),
  HSP_VALID_TX: tx(hsp.validMandate.tx),
  HSP_OVERCAP_TX: tx(hsp.overCapMandate.tx),
  HSP_SETTLE_ROW: hsp.settlement?.settled
    ? `settled live on the real token, tx ${tx(hsp.settlement.tx)}`
    : "approval and refusal live on the real token; settlement waits on testnet USDC funding (see hsp-live.json)",
  GATEWAY_ROW: hsp.gateway?.attempted === false
    ? "No live gateway order yet: merchant onboarding requires an HSP operations invite plus console app creation for app_key/app_secret. Registration payload prepared (evidence/hsp-registration.json); the client activates with credentials. The mandate, guard, and EIP-3009 settlement legs are live on-chain without it."
    : `QA gateway order created, status ${hsp.gateway.status}`,
  DEPLOY_DATE: dep.deployedAt.slice(0, 10),
  DEPLOY_TXS: [dep.deployTxs.testUsdc, dep.deployTxs.guardTusdc, dep.deployTxs.guardHspUsdc].map(tx).join(" · "),
  EVAL_DATE: ev.runAt.slice(0, 10),
  GAS_THSK: gasThsk,
};

let md = readFileSync(root + "README.md", "utf8");
for (const [k, v] of Object.entries(replacements)) md = md.replaceAll(`{{${k}}}`, v);
const leftover = md.match(/\{\{[A-Z_]+\}\}/g);
if (leftover) console.warn("unfilled tokens:", leftover);
writeFileSync(root + "README.filled.md", md);
console.log("wrote README.filled.md");
