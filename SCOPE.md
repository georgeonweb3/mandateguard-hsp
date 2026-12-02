# HSK Chain Horizon Hackathon (Seoul) — winner-first scope

Scoped Wed 2026-12-02 10:39 WAT. Deadline: Thu 2026-12-03 04:00 UTC (05:00 WAT). Time left at scope: ~18.3 hours.
Standard followed: ~/workspace/submission-standard.md (Step 0 win angle, favorite test, gates 1-14) and ~/workspace/winners-library/PLAYBOOK.md (12 patterns).

## 1. Brief facts (sourced)

Source: DoraHacks official page, fetched 2026-12-02 (page crawled 2026-11-27): https://dorahacks.io/hackathon/hskchainseoul/detail

- Event: HSK Chain Horizon Hackathon, Seoul edition. Online build Nov 20 to Dec 3, 2026. Demo Day Dec 5 in Seoul (live pitches + Q&A). Winners announced Dec 6. Prizes paid within 14 working days.
- Deadline: registration and submission close together Dec 3, 2026, 13:00 KST = 04:00 UTC = 05:00 WAT. Late submissions rejected. Internal submit target: 04:30 WAT Dec 3.
- Prize pool: 12,000 USDT total, 6,000 USDT per track. Per track: 1st 3,000 / 2nd 2,000 / 3rd 1,000 USDT.
- Track 1, AI Agent Trading: autonomous trading agent on a DEX such as HSKSwap, market monitoring, signal detection, autonomous execution, strict risk controls and stop-loss, conversational UI for positions, PnL, and risk settings.
- Track 2, Agent Payments & A2A Settlement (our track): use HSP (HashKey Settlement Platform) API for agent-to-agent payments. Flow per brief: the Payment Agent takes the receiving agent's payment terms and creates a Payment Mandate; after the wallet signature, HSP's existing Gateway verifies and executes the on-chain payment. HSP API docs: https://hashkey-merchant.github.io/en/index.html#/ (JS-rendered; read in browser at build start). HSP user manual via HashFans top menu. HSP is x402-compatible and built for agent payment authorization (mandates) with auditable on-chain receipts (HashKey HSP release, Nov 12, 2026).
- Submission requirements: individuals and teams from any country (Nigeria eligible, no exclusion stated); entries original and built or rebuilt during the hackathon; build on HSK Chain; officially recommended products/frameworks earn bonus points (HSP is the recommended product for Track 2); payment track must use HSP; provide a demo video and a Git link.
- Mainnet rule, exact shape: "Winning teams must deploy their projects on HSK Chain mainnet to claim a prize" and "Teams selected for the demo must deploy their smart contracts to HSK Chain Mainnet." So the submission itself can be testnet-live with a mainnet deploy step executed on selection (Dec 4-5) or before claiming. Mainnet deploy needs HSK gas: a George-gated spend (est. $2-5), prepared in advance, never a surprise blocker.
- Demo selection: judges review every entry; limited pitch slots; projects should show completeness, technical maturity, innovation. Teams pitching in person in Seoul get priority; non-Korea teams may present online. George presents online: a small, named disadvantage.
- Judging: no published weights. "Fair, comprehensive evaluation" plus the completeness/maturity/innovation language. Our criterion table therefore maps to: HSP usage (mandatory + bonus), completeness (repo + live demo + video), technical maturity (tests, deployed contracts, tx receipts), innovation (the refusal-as-transaction angle), demo-day pitch readiness.

Chain facts (verified 2026-12-02 via HSK docs and live projects):
- HSK Chain is an OP-stack EVM chain (op-reth). Testnet chain ID 133, RPC https://testnet.hsk.xyz, explorer https://testnet-explorer.hskchain.net. Mainnet chain ID 177, RPC https://mainnet.hsk.xyz, explorer https://explorer.hsk.xyz.
- Solidity/Foundry standard. Prior HSK testnet projects deploy and verify on the Blockscout explorer (e.g. HashGuard, chain 133).
- Known friction: HSP testnet USDC availability has blocked at least one competitor's first HSP payment. Fallback priced in below (self-deployed test ERC20 for the guard loop; HSP gateway call wired per the agentic payment guide, one real HSP testnet payment attempted and reported honestly either way).

## 2. Winner study (Step 0, item 2)

Comparable winners and the live field, from the winners library and this track's visible entries:

- Playbook Pattern 1 (adversary demo, 5 of 5 sets): Awning gave the attacker the agent's real key; $1.98 escaped a $2,000 vault. Errand: 0 of 15 password leaks vs 15 of 15 for normal agents. Every money/guard winner quoted what got through.
- Pattern 7 (5 of 5): deterministic code owns the safety decision; the model only proposes; the refusal is on the record. Ardoise: "There is no AI in it: the agent follows a mandate, and the contracts enforce that mandate." That sentence is Track 2's brief in winner form.
- Pattern 2 (5 of 5): one checkable number is the memorable moment. Pattern 3: worked example above the fold. Pattern 4: real-vs-simulated table, volunteered limits. Pattern 6: two-minute stranger test, no wallet, no funding step. Pattern 9: dated proof log + one row per judging criterion. Pattern 10: solo scope discipline, one provable loop.
- Same angle, deeper eval wins (Homeward vs Clearsheet): when another entry builds the same angle, depth of evidence decides.

Live Track 2 field (checked 2026-12-02):
- AgentSettle (Ultravioleta DAO, a team): x402 + EIP-3009 USDC settlement, buyer spend caps 0.50 USDC/tx and 5.00 USDC/day, HSP integration built and tested but first HSP QA payment still pending HashKey testnet USDC; demo payment shown was on Ethereum Sepolia; has a HashKey mainnet contract. Closest same-angle entry. Its caps are client-side configuration; no adversary eval published; no completed HSP payment on HSK yet.
- AgentPay Passport: deterministic policy gate before wallet prompt, live testnet registry proof (PaymentEvidenceRegistry), but a human buyer always signs and escrow settlement is "planned". Human-in-loop control center, not an autonomous-agent guard.
- HashGuard (Oluwa-Laughter): human-facing escrow payments with claim links on HSK testnet. Not agent mandates.

Gap in the field: nobody makes the refusal itself an on-chain transaction, and nobody publishes a stolen-key adversary eval on HSK. That is the win lane.

George's reusable assets (no zero start):
- Aegis.sol (367 lines, Foundry, tests + deploy script at ~/workspace/scratch/aegis-base/contracts/): createAgent with dailyLimit + perTxLimit, freeze/unfreeze, agentSpend with deterministic checks. Direct base for MandateGuard.
- tgp-guard (~/workspace/scratch/tgp-guard/guard.mjs): x402 payment guard with 3-source price quorum, ALLOW/HOLD/BLOCK verdicts, off-market BLOCK at >1% deviation. Reused as the agent-side proposer and the mandate price-sanity layer.
- Bankr skills package (github.com/georgeonweb3/bankr-blockchainiq-skills): pre-trade risk gate ALLOW / ALLOW_REDUCED / BLOCK, tests 11/11 green; prior adversary eval: prompt-only agent drained $990 of $1,000, gated agent let out $160 inside mandate ($830 prevented). Prior proof; the HSK entry reruns the eval on-chain and quotes the new number.

## 3. Win thesis (Step 0, items 1 and 3)

Build pick: **MandateGuard for HSP** (Track 2 only). One loop: a Payment Agent proposes an HSP Payment Mandate; a deterministic on-chain guard approves or refuses it before any signature reaches the HSP Gateway; approved mandates execute and settle with an on-chain receipt; refused mandates are permanent MandateRefused transactions.

Hook: "Your agent signs the mandate. The chain decides if it may."

Win thesis (one sentence, names the adversary eval): "MandateGuard is the only Track 2 entry where a stolen agent key's worst day is a number on HSK Chain: five live attacks on a $1,000 mandate vault (over-cap, unlisted payee, split-to-evade, replay, expired-mandate reuse) extract at most one in-mandate payment, and every refusal is a MandateRefused transaction a judge can open."

Favorite test: "A judge picking a winner from the strongest plausible field picks MandateGuard because its five-attack adversary table on HSK testnet shows exactly what a stolen key can and cannot take, with each refusal linked to its transaction, while the closest rival's caps are client-side settings with no completed HSP payment on HSK." Pass condition: the eval table exists with real tx hashes and one real end-to-end mandate settlement completes on chain 133. If the HSP gateway payment cannot complete (testnet USDC blocker), the entry is a contender, not a favorite, and George hears that plainly before submission.

Single most memorable moment: the demo's attack button. Judge clicks "Attack with stolen key"; the chain answers with a red MandateRefused receipt: attempted $950, extracted $0, reason PER_MANDATE_CAP, tx hash on screen. Video opens on that refusal (Playbook Pattern 1 + 6).

## 4. Build scope for the remaining hours

In scope (one loop, Pattern 10):
1. MandateGuard.sol on HSK testnet (chain 133), adapted from Aegis.sol: owner-set policy per agent (perMandateCap, dailyCap, payee allowlist, mandate TTL, freeze). proposeMandate(payee, amount, termsHash, expiry) runs deterministic checks and either emits MandateApproved(mandateId) or MandateRefused(reasonCode) and moves nothing. executeMandate(mandateId) settles the approved mandate (test ERC20 transfer now; HSP Gateway call wired at the same seam) and emits MandateSettled with receipt hash. Replay protection via mandateId + termsHash binding. Refusal reason codes: PER_MANDATE_CAP, DAILY_CAP, PAYEE_NOT_ALLOWLISTED, MANDATE_EXPIRED, REPLAY, AGENT_FROZEN, PRICE_OFF_MARKET (oracle sanity hook, tgp-guard quorum verdict recorded on-chain as a signed attestation input).
2. Foundry test suite: policy checks, each refusal path, replay, expiry, daily-cap accumulation, split-attack. Target: all green, count quoted in README.
3. Agent proposer (Node, viem): reads receiving agent's terms, runs tgp-guard-style risk gate (ALLOW / ALLOW_REDUCED / BLOCK with 3-source price quorum where a price is quoted), proposes mandate on-chain, on approval signs and submits to HSP Gateway per the agentic payment guide. Fallback if HSP testnet payment is blocked: settle via MandateGuard's own ERC20 path and state the HSP seam honestly in the real-vs-simulated table (HSP mandate schema mirrored; gateway call code present and unit-tested against the guide's flow).
4. Adversary eval script: attacker holds the real agent key; five scripted attacks against a $1,000 test vault; outputs the eval table (attack, attempted, extracted, refusal reason, tx hash) into evidence/ and the README.
5. Demo page (static, hosted): two-minute stranger test. No wallet needed: pre-funded testnet agent, three buttons (Pay a valid mandate, Attack with stolen key, Split attack), each shows the live chain result and explorer link. Live contract state read on page open (Pattern 6 proof-page form).
6. Video, 2-3 minutes: opens on the refusal, then the valid payment settling, then the eval table, then the one-line architecture (agent proposes, contract refuses, HSP settles).
7. Submission package: public GitHub repo (description set), README with hook + worked example + adversary number + real-vs-simulated table + criterion table + dated proof log (gates 3, 4, 7, 9, 14), DoraHacks writeup tailored to Track 2 language (gate 6), mainnet deploy script + runbook (deploy on selection; George funds gas).

Cut (named, with reasons):
- Track 1 trading agent: second build, solo 18 hours, one loop wins (Pattern 10). Revisit only if Track 2 ships early with buffer.
- Conversational UI, multi-agent marketplace, KYC/identity layer: AgentPay Passport's lane; not needed for the refusal loop.
- Mainnet deployment before submission: rules require it on demo selection / prize claim, not at submission. Script ready; execution is George-gated on HSK gas.
- Real-money anything: testnet only. No mainnet transactions in this build window.

Blockers verified before build (gate 2):
- Eligibility: any country may enter; solo allowed; free. Nigeria: no exclusion found. OK.
- Registration: handled separately in browser (parent task). Submission needs the DoraHacks project form + Git link + demo video.
- HSP access: docs JS-rendered; agentic payment guide fetch failed once (405), re-read in browser at build start. If HSP requires merchant onboarding/keys that cannot complete in-window, fallback in item 3 above applies and the writeup says so (Pattern 4).
- Testnet gas: chain 133 faucet (tHSK) needed for deploys; verify in hour 1. Mainnet gas: George decision, ~$2-5 HSK, only on selection.

## 5. Hour-by-hour order (WAT, Dec 2-3)

- 11:00-12:00 — HSP guide read in browser; testnet wallet + faucet; deploy test ERC20 + MandateGuard v1 to chain 133; explorer links captured.
- 12:00-14:00 — Mandate lifecycle complete (propose/approve/refuse/execute); Foundry suite green; deploy script for mainnet written and dry-run on testnet.
- 14:00-16:00 — Agent proposer with risk gate; HSP Gateway execute path wired (or fallback seam + honest table row); one full end-to-end mandate settled on testnet with tx hash.
- 16:00-17:30 — Adversary eval: five attacks run live; eval table + max-extractable number written to evidence/ and README draft.
- 17:30-19:00 — Demo page: three one-click runs against live testnet state; stranger-test check (fresh browser, under two minutes to the refusal).
- 19:00-20:30 — Video: record and cut, opens on refusal, eval table on screen, architecture in one line. Frame + audio QA.
- 20:30-22:00 — README + DoraHacks writeup final: hook, worked example with real numbers, adversary number, criterion table, real-vs-simulated table, proof log. Humanizer + unslop pass recorded (gate 11).
- 22:00-23:30 — Repo public (description set, links verified); DoraHacks submission form filled end to end; buffer for fixes.
- Dec 3 00:00-04:30 — Final verification pass (every number agrees, every link opens, video plays); submit by 04:30 WAT. Mainnet deploy runbook handed to George for the Dec 4 selection moment.

## 6. Submission package checklist

- [ ] Public GitHub repo, description set, README opens with hook + worked example + adversary number + live demo link (gates 1, 3, 4, 7)
- [ ] MandateGuard deployed + verified on HSK testnet (chain 133), addresses + tx hashes in README proof log
- [ ] Foundry tests all green, count quoted
- [ ] Adversary eval table: 5 attacks, attempted vs extracted, refusal tx hashes (gate 12)
- [ ] One-line safety-owner statement naming the refusing code path (gate 13)
- [ ] Real-vs-simulated table + one named, quantified weakness with fix (gate 14)
- [ ] Criterion table: HSP usage / completeness / technical maturity / innovation / demo readiness, one row each (Pattern 9)
- [ ] Live demo page, two-minute stranger test passed (gate 1, Pattern 6)
- [ ] Demo video 2-3 min, opens on the refusal
- [ ] DoraHacks writeup tailored to Track 2 (gate 6), humanizer + unslop pass recorded (gate 11)
- [ ] Track 2 selected; Track 1 only if honestly fits and time remains (gate 8)
- [ ] Mainnet deploy script + runbook ready; George briefed on the gas decision for Dec 4 selection
- [ ] Submitted by 04:30 WAT Dec 3, confirmation screenshot saved

## 7. Honest odds

Field reality: a funded DAO team (AgentSettle) with a mainnet contract and merged x402 facilitator support; a polished control-center entry (AgentPay Passport) with a live demo; Seoul in-person pitch priority against an online presenter; ~18 hours solo against teams that had 13 days. Our edge is real but narrow: the only on-chain refusal record plus a stolen-key eval table, built on three already-working George assets.

- Any prize (top 3, Track 2): 25-35% if the eval table and one settled testnet mandate land; 10-15% if the HSP payment path stays blocked and the fallback seam carries the demo.
- 1st place: ~10%. The favorite test passes only with the completed eval + settlement; without them this ships as a contender and George decides with eyes open.
- Expected value at midpoint odds: ~0.3 x ~1,800 USDT average prize ≈ 540 USDT, for zero entry cost. Worth the night.

## 8. Scaffold created (2026-12-02)

~/workspace/scratch/hsk-horizon/
- SCOPE.md (this file)
- README.md (draft: hook, worked example, proof placeholders marked [FILL AFTER EVAL], real-vs-simulated table, criterion table)
- contracts/ Foundry project: src/MandateGuard.sol (Aegis-derived mandate guard), src/TestUSDC.sol, test/MandateGuard.t.sol, script/Deploy.s.sol (testnet 133 + mainnet 177 targets), foundry.toml
- agent/src/proposer.mjs (risk-gate proposer stub wired to tgp-guard verdicts), agent/src/adversary.mjs (five-attack eval runner stub)
- demo/index.html (three-button stranger-test page skeleton)
- submission/checklist.md (package checklist + DoraHacks field map)
- evidence/ (eval outputs land here)

Nothing submitted. No mainnet transactions. No spending.
