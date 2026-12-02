# DoraHacks submission fields — ready to paste

Event: HSK Chain Horizon Hackathon (Seoul). Portal: https://dorahacks.io/hackathon/hskchainseoul/detail
Deadline: Dec 3, 2026, 04:00 UTC (05:00 WAT). Submit by 04:30 WAT.
Track: Agent Payments & A2A Settlement (HSP)

## Title
MandateGuard for HSP — the mandate firewall for agent payments

## One-liner
Your agent signs the mandate. The chain decides if it may.

## Description (paste)

When an agent pays another agent, the thing standing between a stolen key and an empty vault is usually a prompt. MandateGuard replaces that with contract code. It is a deterministic on-chain firewall for HSP agent payments on HSK Chain: the Payment Agent proposes an HSP Payment Mandate, and MandateGuard approves or refuses it against the owner's policy before any signature reaches settlement. A refusal moves nothing and stays on the record as a MandateRefused transaction.

How it works. The receiving agent issues HSP Cart Mandate terms (x402 v2 method data, USD total, expiry). The Payment Agent hashes them the HSP way (SHA-256 of the canonical JSON = cart_hash), runs a three-source price-quorum risk gate (ALLOW / HOLD / BLOCK), and proposes the mandate on-chain with termsHash = cart_hash. MandateGuard checks per-mandate cap, daily cap, payee allowlist, price sanity (1% deviation cap, 5-minute staleness), replay, expiry, and freeze, in that order, and emits MandateApproved or MandateRefused with a reason code. Approved mandates settle through EIP-3009, the protocol HSP uses for USDC, with the authorization nonce bound to the cart_hash, so a signature can only ever execute the exact terms the guard approved.

We attacked it with the agent's real stolen key. Five attacks against a 1,000 tUSDC vault (caps: $100 per mandate, $250 per day, one allowlisted payee), every row a transaction on HSK testnet: over-cap $950 refused (PER_MANDATE_CAP); attacker's own wallet $100 refused (PAYEE_NOT_ALLOWLISTED); split $100x3 settled two to the allowlisted payee and refused the third (DAILY_CAP); replay of settled terms refused (REPLAY); execution after expiry refused (MANDATE_EXPIRED). Extracted by the attacker: $0. Total outflow $240, all to the allowlisted payee, inside the daily cap. Full table with tx hashes in the repo README and evidence/adversary-eval.json.

On the HSP side, mandate terms use the real HSP Cart Mandate schema and cart_hash computation from the published HSP docs. A second MandateGuard instance runs against the real HSP testnet USDC (0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6) with live approval and refusal transactions. The HSP Gateway client (HMAC-SHA256 request signing, ES256K merchant JWT, QA host) is implemented to spec in agent/src/hsp.mjs; merchant onboarding requires an HSP operations invite plus console app creation, and our registration payload is prepared in evidence/hsp-registration.json. The mandate, guard, and EIP-3009 settlement legs are live on-chain today.

24 Foundry tests pass, covering every refusal path. The live demo page needs no wallet: pre-funded demo agents, three attack buttons and a valid-pay button against live testnet state. Mainnet: contracts deploy to HSK Chain mainnet (177) on demo selection per event rules; deploy script and runbook in the repo (contracts/script/Deploy.s.sol), pointing at HSP mainnet USDC 0x054ed45810DbBAb8B27668922D110669c9D88D0a.

Built solo by George Agbe (georgeonweb3), extending his Aegis spend-guard and tgp-guard risk gate. The same gate design prevented $830 of a $1,000 drain in a prior adversary eval; this entry reruns that eval on HSK Chain, where every refusal is a transaction a judge can open.

## Git link
https://github.com/georgeonweb3/mandateguard-hsp

## Demo video link
[FILL after upload: YouTube unlisted URL]

## Demo / live link
[FILL after deploy: Vercel URL]

## Contract addresses (HSK testnet, chain 133)
- MandateGuard (tUSDC): [FILL from evidence/deployment.json]
- MandateGuard (HSP USDC): [FILL]
- TestUSDC: [FILL]
- HSP testnet USDC: 0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6

## Mainnet note (paste if asked)
Contracts deploy to HSK Chain mainnet (177) on demo selection per event rules. Deploy script and runbook are in the repo (contracts/script/Deploy.s.sol); the guard points at HSP mainnet USDC 0x054ed45810DbBAb8B27668922D110669c9D88D0a. The contract is chain-agnostic; nothing changes between 133 and 177.

## Team
Solo: George Agbe (georgeonweb3). Online presentation for Demo Day.
