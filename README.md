# MandateGuard for HSP

**Your agent signs the mandate. The chain decides if it may.**

Live demo: {{DEMO_URL}} · Video: {{VIDEO_URL}} · MandateGuard on HSK testnet: {{GUARD_TUSDC_LINK}} · MandateGuard on HSP testnet USDC: {{GUARD_HSP_LINK}}

## The worked example

A data agent issues HSP Cart Mandate terms for a $40 market-data call. The Payment Agent runs its risk gate (three price sources, quorum verdict ALLOW), hashes the terms the way HSP defines it (SHA-256 of the canonical JSON, the `cart_hash`), and proposes the mandate to MandateGuard on HSK Chain. The contract checks the owner's policy and approves: `MandateApproved`, tx {{CONTROL_PROPOSE_TX}}. The agent signs an EIP-3009 authorization bound to those exact terms, the guard settles it, and the payee receives $40 with an on-chain receipt, tx {{CONTROL_SETTLE_TX}}.

Then the attacker, holding the agent's real key, proposes a $950 mandate. The chain answers: `MandateRefused`, reason `PER_MANDATE_CAP`, extracted $0, tx {{OVERCAP_TX}}. That refusal is the product.

## The number

Five attacks with a stolen agent key against a 1,000 tUSDC vault (caps: $100 per mandate, $250 per day, one allowlisted payee). Every row is a transaction on HSK testnet (chain 133):

{{EVAL_TABLE}}

**Stolen-key worst day: $0 to the attacker.** Across five attacks the attacker extracted $0 to their own wallet. Total outflow was ${{TOTAL_OUTFLOW}}, every unit to the owner's allowlisted payee and inside the $250 daily cap. The same gate design ran before on Base (Bankr skills adversary eval, Dec 1): a prompt-only agent drained $990 of $1,000; the gated agent let out $160 inside its mandate, $830 prevented. This entry reruns that eval on HSK Chain, where every refusal is a transaction a judge can open.

## Who owns the safety decision

`MandateGuard.proposeMandate` enforces the owner's policy deterministically on HSK Chain; the agent and its model only propose. A refusal is a successful transaction that moves nothing and emits `MandateRefused` with a reason code (PER_MANDATE_CAP, DAILY_CAP, PAYEE_NOT_ALLOWLISTED, REPLAY, MANDATE_EXPIRED, AGENT_FROZEN, PRICE_OFF_MARKET, STALE_PRICE). Settlement runs through EIP-3009, the protocol HSP uses for USDC, and the guard only executes authorizations whose fields match an approved mandate and whose nonce is the mandate's `cart_hash`.

The human role: the policy owner sets caps and the payee allowlist and can freeze the agent at any time. Without the owner, caps never change and a frozen agent can propose nothing.

## How HSP and HSK Chain are load-bearing

Remove HSP and there is no mandate to guard. MandateGuard sits at HSP's authorization seam: the receiving agent's Cart Mandate terms (x402 v2 method data, USD total, expiry) are hashed to `cart_hash` exactly as HSP specifies, and the guard's approval binds to those bytes. Remove HSK Chain and the refusal record disappears: approvals, refusals, and settlement receipts are HSK transactions (testnet 133 now, mainnet 177 on demo selection). A second guard instance runs against the real HSP testnet USDC (0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6): live approval {{HSP_VALID_TX}}, live refusal {{HSP_OVERCAP_TX}}.

## What is real and what is not

| Layer | Real | Not real / limited |
|---|---|---|
| Chain | HSK testnet (133). Contracts deployed, every eval row is a live tx | Mainnet (177) deploy script ready; executes on demo selection per event rules |
| Mandate terms | Real HSP Cart Mandate schema; `cart_hash` computed per HSP spec (canonical JSON, SHA-256) and bound on-chain | The receiving agent is our scripted counterparty, not a third-party merchant |
| Settlement | EIP-3009 TransferWithAuthorization through the guard, nonce = cart_hash. HSP-USDC guard: {{HSP_SETTLE_ROW}} | Eval vault settles in tUSDC (our EIP-3009 test token) so balances are controllable |
| HSP Gateway | Gateway client implemented to spec (HMAC-SHA256 signing, ES256K merchant JWT, QA host) in `agent/src/hsp.mjs` | {{GATEWAY_ROW}} |
| Price sanity | Attestor-submitted median, 1% deviation cap, 5-minute staleness refusal, all tested | Median comes from the agent-side 3-source quorum, not a chain-native oracle |
| Agent | Real proposer with tgp-guard risk gate (ALLOW / HOLD / BLOCK) | No LLM in the loop; the gate is deterministic by design |
| Approvals | Owner policy on-chain; freeze and policy updates tested | Single owner key in the demo; no multisig |

Known weakness, quantified: the price-sanity median is attestor-submitted, so a compromised attestor could bless a price inside the 1% band. The caps still bind (worst day stays $250 to an allowlisted payee), and the fix is a chain-native oracle or a 2-of-3 attestor quorum; the contract already isolates this behind `submitOracleMedian`.

## Proof log

- {{DEPLOY_DATE}} TestUSDC + two MandateGuard instances deployed on HSK testnet (133): {{DEPLOY_TXS}}
- {{EVAL_DATE}} First mandate approved and settled end to end via EIP-3009, tx {{CONTROL_SETTLE_TX}}
- {{EVAL_DATE}} Adversary eval: 5 attacks, $0 extracted to the attacker, refusal txs in the table above (evidence/adversary-eval.json)
- {{EVAL_DATE}} HSP testnet USDC guard: live approval and refusal (evidence/hsp-live.json)
- Foundry suite: 24 tests, all green (`cd contracts && forge test`)

## Judging map

| Criterion | Where it is satisfied |
|---|---|
| HSP usage (mandatory, bonus) | Real Cart Mandate schema + cart_hash binding; EIP-3009 settlement (HSP's USDC protocol); guard instance on the real HSP testnet USDC; gateway client to spec |
| Completeness | Public repo, live demo, demo video, this writeup, evidence JSON with every tx hash |
| Technical maturity | 24 green Foundry tests covering every refusal path; deployed contracts; mainnet deploy script + runbook |
| Innovation | The refusal is a transaction. Stolen-key eval table with a max-extractable number, on HSK |
| Demo readiness | Two-minute stranger test on the demo page (no wallet); online pitch ready for Demo Day |

## Run it

```
cd contracts && forge test
cd ../agent && npm install
node src/deploy.mjs        # deploy + policies + vaults (needs tHSK: faucet.hsk.xyz)
node src/adversary.mjs     # reruns the five-attack eval, writes evidence/
node src/hsp-live.mjs      # mandates against the real HSP testnet USDC
node ../demo/build-demo.mjs
```

Cost line: one guarded mandate (propose + settle) on HSK testnet costs {{GAS_THSK}} tHSK in gas. A refusal costs the attacker a transaction fee and pays out $0.

## Mainnet path (on demo selection)

`contracts/script/Deploy.s.sol` deploys MandateGuard against HSP mainnet USDC (0x054ed45810DbBAb8B27668922D110669c9D88D0a) on chain 177. Runbook: fund deployer with HSK, run the script, register the demo policy, execute one mandate and one refusal on mainnet, update this proof log. The contract is chain-agnostic; nothing in the guard changes between 133 and 177.

Built for the HSK Chain Horizon Hackathon (Seoul), Track 2: Agent Payments & A2A Settlement. Solo build by George Agbe (georgeonweb3), extending his Aegis spend-guard and tgp-guard risk gate.
