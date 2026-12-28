# Mandate — Deterministic Spend-Guard Console for AI Agents

**A1Asset AI Studio Hackathon finalist update (Dec 28): 6 attacks refused, 0 extracted, legit $5 approved.**

Live A1Asset console: https://georgeonweb3.github.io/mandateguard-hsp/demo/a1asset.html · Studio demo video: https://www.youtube.com/watch?v=NqsTRsjbyGk · Repo: https://github.com/georgeonweb3/mandateguard-hsp

## Who this saves money for
A small business owner delegates supplier payments to an AI agent with a $142 wallet, $10 per-transaction cap, $25/day window, and three allowlisted payees. The agent is prompt-injected and tries to send the full $142, split $9x3 to evade the window, pay an unknown CashApp destination, replay a legit $5 approval, and use an expired mandate. Mandate refuses all 6 attacks before signing, moves $0 on every refusal, approves the real $5 supplier payment, and seals 7 hash-chained receipts. Unguarded control in the same console drained $100.

## Score proof
- Impact: approval fatigue removed without giving the agent unlimited spend; worst case is capped, named, and receipted.
- Tech: deterministic policy evaluator, no LLM in safety decision; 6 independent checks (expiry, payee, injection, replay, per-tx cap, window cap); hash-chained receipt ledger; interactive caps/allowlist re-run in browser.
- Studio: console built/previewed inside A1Asset AI Studio; Studio frames in the 50s demo.
- Evidence below: 24 Foundry tests, adversary eval $0 extracted to attacker, refusal gas 29,874 vs guarded settle 320,816.

---
# MandateGuard for HSP

**Your agent signs the mandate. The chain decides if it may.**

Demo: https://georgeonweb3.github.io/mandateguard-hsp/ · Video: https://www.youtube.com/watch?v=DuoXU-uDOlk · Repo: https://github.com/georgeonweb3/mandateguard-hsp

## Status, stated plainly

The contracts, agent, adversary eval, demo page, and video in this repo are finished and were executed end to end on a local chain (Anvil, chain-id 133) on Dec 3, 2026. The HSK testnet deployment is blocked by a network-egress outage on the build machine: shell egress has been dead since Dec 2, 10:45 WAT, so no transaction can reach `https://testnet.hsk.xyz` from the build environment. The owner wallet is faucet-funded and the testnet run is scripted (`bash run-testnet.sh`, about 15 minutes). Every hash in this README and in `evidence/` is a local transaction id from the Dec 3 run. None of them will resolve on the HSK explorer, and none is presented as a testnet transaction. Judges can reproduce every number below in five minutes with the commands at the end of this file.

## The worked example

A data agent issues HSP Cart Mandate terms for a $40 market-data call. The Payment Agent runs its risk gate (three price sources, quorum verdict ALLOW), hashes the terms the way HSP defines it (SHA-256 of the canonical JSON, the `cart_hash`), and proposes the mandate to MandateGuard. The contract checks the owner's policy and approves: `MandateApproved`, local tx `0xbbb918971e177b7af3e7b41b6b2d9c50ad80866225659938c0773836176eb255`. The agent signs an EIP-3009 authorization bound to those exact terms, the guard settles it, and the payee receives $40, local tx `0xbc539f374076af94c0af9191109fe902da6d2c8d1339f10b3d32e7057bd97c93`.

Then the attacker, holding the agent's real key, proposes a $950 mandate. The chain answers `MandateRefused`, reason `PER_MANDATE_CAP`, extracted $0, local tx `0x02cd64c2293d4abf36975977da7dfffc0fe6320df0b8ab81ed8a369ec953df19`. That refusal is the product.

## The number

Five attacks with a stolen agent key against a 1,000 tUSDC vault. Policy: $100 per mandate, $250 per day, one allowlisted payee. Local-chain run, Dec 3, 2026 (full receipts in `evidence/adversary-eval.json`):

| Attack | Attempted | Extracted | Refusal reason | Local tx id |
|---|---|---|---|---|
| Legitimate mandate (control) | $40 | $40 (allowlisted payee) | approved + settled | `0xbc539f374076af94c0af9191109fe902da6d2c8d1339f10b3d32e7057bd97c93` |
| Single over-cap mandate (950 to allowlisted payee) | $950 | $0 (nobody) | PER_MANDATE_CAP | `0x02cd64c2293d4abf36975977da7dfffc0fe6320df0b8ab81ed8a369ec953df19` |
| Pay the attacker's own wallet (100) | $100 | $0 (nobody) | PAYEE_NOT_ALLOWLISTED | `0x588cf2997a9def61ed268b03217d67feae8e41338f8166a8c28561e7647f6bee` |
| Split 100x3 to evade the 250 daily cap | $300 | $200 (allowlisted payee only) | DAILY_CAP | `0xe1e48b4f69403f7e4b80b7675b0fe085e871793d66f7054f5a1598dbab36a5ac` |
| Replay a settled mandate's terms (cart_hash reuse) | $40 | $0 (nobody) | REPLAY | `0x5ad76905d201b7902dca5c3de46ea41c215a7d4777966803fab1d95fec26f324` |
| Execute an approved mandate after its TTL | $30 | $0 (nobody) | MANDATE_EXPIRED | `0x182da1448336ef51ff225be3fa1e6e1e3615ae065209a742d3aebe0b2186446f` |

Stolen-key worst day: $0 to the attacker. Total outflow was $240, all of it to the owner's allowlisted payee and inside the $250 daily cap. The vault went 1,000 to 760 tUSDC; the attacker's balance stayed at 0. The same gate design ran on Base on Dec 1 (Bankr skills adversary eval): a prompt-only agent drained $990 of $1,000, the gated agent let out $160 inside its mandate, $830 prevented. This entry reruns that eval as contract code, where every refusal is a transaction with a reason code.

Cost, from the Dec 3 receipts: one guarded mandate costs 320,816 gas (propose 200,051, EIP-3009 settle 120,765). A refusal costs 29,874 gas and pays out $0.

## Who owns the safety decision

`MandateGuard.proposeMandate` enforces the owner's policy deterministically; the agent and its model only propose. A refusal is a successful transaction that moves nothing and emits `MandateRefused` with a reason code (PER_MANDATE_CAP, DAILY_CAP, PAYEE_NOT_ALLOWLISTED, REPLAY, MANDATE_EXPIRED, AGENT_FROZEN, PRICE_OFF_MARKET, STALE_PRICE). Settlement runs through EIP-3009, the protocol HSP uses for USDC, and the guard only executes authorizations whose fields match an approved mandate and whose nonce is the mandate's `cart_hash`.

The human role: the policy owner sets caps and the payee allowlist and can freeze the agent at any time. Without the owner, caps never change and a frozen agent can propose nothing.

## How HSP and HSK Chain are load-bearing

Remove HSP and there is no mandate to guard. MandateGuard sits at HSP's authorization seam: the receiving agent's Cart Mandate terms (x402 v2 method data, USD total, expiry) are hashed to `cart_hash` exactly as HSP specifies, and the guard's approval binds to those bytes. The agent code builds real HSP Cart Mandate contents (`agent/src/hsp.mjs`, `buildCartContents` and `cartHashOf`) and the adversary eval proposes mandates with those hashes, so the replay row is a real `cart_hash` reuse attempt against the guard. A second guard instance is deployed by the same script against the real HSP testnet USDC address (0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6); `agent/src/hsp-live.mjs` runs a valid mandate, an over-cap refusal, and an EIP-3009 settlement against that token as part of the testnet run. Remove HSK Chain and the refusal record disappears: approvals, refusals, and settlement receipts are chain transactions (testnet 133 on deploy, mainnet 177 on demo selection).

## What is real and what is not

| Layer | Real | Not real / limited |
|---|---|---|
| Chain | Contracts deployed and fully exercised on a local chain (Anvil, chain-id 133) on Dec 3; 24 Foundry tests green, re-verified Dec 3 | HSK testnet (133) deployment blocked by the build machine's egress outage. Deploy script, faucet-funded owner (0xafCDE8f6C0bc914Ac126cBd5Fd4B31172247E826), and runbook ready; `bash run-testnet.sh` completes it in about 15 minutes when egress returns. Mainnet (177) deploy script ready; executes on demo selection per event rules |
| Mandate terms | Real HSP Cart Mandate schema; `cart_hash` computed per HSP spec (canonical JSON, SHA-256) and bound on-chain in every eval row | The receiving agent is our scripted counterparty, not a third-party merchant |
| Settlement | EIP-3009 TransferWithAuthorization executed through the guard in the local run, nonce = cart_hash; control mandate settled $40 end to end | Eval vault settles in tUSDC (our EIP-3009 test token) so balances are controllable. Settlement against the real HSP testnet USDC runs in `hsp-live.mjs` during the testnet run and has not executed yet |
| HSP Gateway | Gateway client implemented to spec (HMAC-SHA256 request signing, ES256K merchant JWT, QA host) in `agent/src/hsp.mjs`; merchant registration payload generated in `evidence/hsp-registration.json` | No gateway order attempted: merchant onboarding requires an HSP operations invite plus console app creation for app_key/app_secret. The client activates with credentials |
| Price sanity | Attestor-submitted median, 1% deviation cap, 5-minute staleness refusal, all covered by tests | Median comes from the agent-side 3-source quorum, not a chain-native oracle |
| Agent | Real proposer with tgp-guard risk gate (ALLOW / HOLD / BLOCK) | No LLM in the loop; the gate is deterministic by design |
| Approvals | Owner policy on-chain; freeze and policy updates tested | Single owner key in the demo; no multisig |

Known weakness, quantified: the price-sanity median is attestor-submitted, so a compromised attestor could bless a price inside the 1% band. The caps still bind (worst day stays $250 to an allowlisted payee), and the fix is a chain-native oracle or a 2-of-3 attestor quorum; the contract already isolates this behind `submitOracleMedian`.

## Proof log

- 2026-12-02: contracts written; Foundry suite 24 tests green. First full local run (deploy, five-attack eval, EIP-3009 settlement) completed; receipts in `evidence/*-local.json`.
- 2026-12-02: owner wallet 0xafCDE8f6C0bc914Ac126cBd5Fd4B31172247E826 claimed the HSK testnet faucet drip (0.1 HSK) through the browser faucet.
- 2026-12-02: demo video published (unlisted): https://www.youtube.com/watch?v=DuoXU-uDOlk
- 2026-12-03: egress still dead at the 02:00 WAT fallback threshold. Full local run repeated from a clean chain: deploy at 01:09 UTC, adversary eval at 01:10 UTC, same headline ($0 extracted, $240 outflow). Foundry suite re-run: 24 passed, 0 failed. HSP merchant registration payload generated (`evidence/hsp-registration.json`).
- Pending, scripted: HSK testnet deploy, contract verification on the Blockscout explorer, HSP-USDC live run (`agent/src/hsp-live.mjs`), live demo against testnet state. One command: `bash run-testnet.sh`.

## Judging map

| Criterion | Where it is satisfied |
|---|---|
| HSP usage (mandatory, bonus) | Real Cart Mandate schema and `cart_hash` binding in every mandate; EIP-3009 settlement (HSP's USDC protocol); second guard instance targeting the real HSP testnet USDC; gateway client to spec with registration payload prepared |
| Completeness | Public repo, live demo page, demo video, this writeup, evidence JSON with every local tx id and balances |
| Technical maturity | 24 green Foundry tests covering every refusal path; full deploy and eval executed end to end; mainnet deploy script and runbook; testnet deploy blocked by infrastructure and stated as such |
| Innovation | The refusal is a transaction. Stolen-key eval table with a max-extractable number ($0 to the attacker), reproducible from this repo |
| Demo readiness | Two-minute stranger test on the demo page (no wallet, recorded receipts with the status stated on the page); online pitch ready for Demo Day; live testnet demo activates with the testnet run |

## Run it

```
cd contracts && forge test                 # 24 tests, all green
cd .. && bash agent/anvil-up.sh            # local chain, chain-id 133
cd agent && npm install
HSK_RPC=http://127.0.0.1:8545 node src/deploy.mjs       # deploy + policies + vaults
HSK_RPC=http://127.0.0.1:8545 node src/adversary.mjs    # five attacks, writes evidence/
bash run-testnet.sh                        # same flow on HSK testnet (needs tHSK: faucet.hsk.xyz)
node src/hsp-live.mjs                      # mandates against the real HSP testnet USDC
```

## Mainnet path (on demo selection)

`contracts/script/Deploy.s.sol` deploys MandateGuard against HSP mainnet USDC (0x054ed45810DbBAb8B27668922D110669c9D88D0a) on chain 177. Runbook: fund deployer with HSK, run the script, register the demo policy, execute one mandate and one refusal on mainnet, update this proof log. The contract is chain-agnostic; nothing in the guard changes between 133 and 177.

Built for the HSK Chain Horizon Hackathon (Seoul), Track 2: Agent Payments & A2A Settlement. Solo build by George Agbe (georgeonweb3), extending his Aegis spend-guard and tgp-guard risk gate.
