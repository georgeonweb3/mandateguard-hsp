# Submission checklist — HSK Chain Horizon (Seoul), Track 2

Deadline: Thu 2026-12-03 04:00 UTC (05:00 WAT). Internal submit target: 04:30 WAT.
Portal: https://dorahacks.io/hackathon/hskchainseoul/detail (registration handled by parent browser task)

## Package gate (submission standard)

- [ ] Repo public on GitHub (georgeonweb3), description set: "MandateGuard for HSP: your agent signs the mandate, the chain decides if it may"
- [x] README final: every token replaced with real numbers/local tx ids; hook + worked example + adversary number in first lines (fallback edition Dec 3)
- [ ] Demo live at a public URL; stranger test passed (fresh browser, refusal reached in under 2 minutes, no wallet)
- [x] Video uploaded unlisted (youtube.com/watch?v=DuoXU-uDOlk), opens on the refusal, eval table on screen
- [ ] Contracts deployed + verified on HSK testnet (133); addresses in README — BLOCKED: VM egress dead since Dec 2 10:45 WAT; fallback ships local-chain receipts labeled as such, testnet run scripted (run-testnet.sh)
- [x] Foundry tests green; count quoted in README and writeup (24/24, re-verified Dec 3)
- [x] Adversary eval table complete with 5 tx ids in evidence/adversary-eval.json (local-chain run Dec 3, labeled local; $0 extracted, $240 outflow)
- [x] Real-vs-simulated table accurate, HSP gateway status stated exactly (fallback edition Dec 3)
- [x] Humanizer + unslop pass on README and DoraHacks writeup; record date + file here: DoraHacks writeup humanized 2026-12-02; fallback rewrite humanizer + unslop copy pass 2026-12-03 (README.md, submission/dorahacks-fields.md, submission/panel-brief.txt)

## DoraHacks fields

- Track: Agent Payments & A2A Settlement (HSP)
- Title: MandateGuard for HSP — the mandate firewall for agent payments
- One-liner: Your agent signs the mandate. The chain decides if it may.
- Description: paste README worked example + adversary table + judging map (tailored, not copied raw)
- Git link: [FILL]
- Demo video link: [FILL]
- Demo/live link: [FILL]
- Contract addresses (testnet 133): [FILL]
- Mainnet note: "Contracts deploy to HSK mainnet (177) on demo selection per event rules; deploy script and runbook in repo (contracts/script/Deploy.s.sol)."

## Mainnet runbook (Dec 4 selection moment, George-gated)

1. George funds deployer with HSK on mainnet (177), est. $2-5 gas. George's tap, his wallet.
2. forge script script/Deploy.s.sol --rpc-url hsk_mainnet --broadcast (TOKEN = HSK USDC address, confirmed at deploy time)
3. Verify contracts on explorer.hsk.xyz; register demo agent policy; run one mandate + one refusal on mainnet; update README proof log with mainnet txs.
4. Reply to organizers with mainnet addresses before Demo Day (Dec 5).

## Final verification (Dec 3, 00:00-04:30 WAT)

- [ ] Every number in README, writeup, video, and demo agrees
- [ ] Every link opens logged-out
- [ ] Video plays start to finish
- [ ] Submission confirmation screenshot saved to evidence/
