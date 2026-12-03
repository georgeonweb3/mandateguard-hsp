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

We attacked it with the agent's real stolen key. Five attacks against a 1,000 tUSDC vault (caps: $100 per mandate, $250 per day, one allowlisted payee): over-cap $950 refused (PER_MANDATE_CAP); attacker's own wallet $100 refused (PAYEE_NOT_ALLOWLISTED); split $100x3 settled two to the allowlisted payee and refused the third (DAILY_CAP); replay of settled terms refused (REPLAY); execution after expiry refused (MANDATE_EXPIRED). Extracted by the attacker: $0. Total outflow $240, all to the allowlisted payee, inside the daily cap. The control mandate ($40) approved and settled end to end via EIP-3009. One guarded mandate costs 320,816 gas; a refusal costs 29,874 gas and pays out $0. Full table with transaction ids and balances in the repo README and evidence/adversary-eval.json.

Status, stated plainly: the eval above was executed end to end on a local chain (Anvil, chain-id 133) on Dec 3, 2026, because the build machine lost network egress on Dec 2 and cannot reach the HSK testnet RPC. The transaction ids in the repo are local ids; none is presented as an HSK testnet transaction. The HSK testnet deployment is scripted and ready (run-testnet.sh, about 15 minutes; owner wallet faucet-funded), and the identical bytecode deploys to chain 133 the moment egress returns. Judges can reproduce every number in five minutes from the repo: forge test (24 tests, all green), then the local deploy and adversary scripts.

On the HSP side, mandate terms use the real HSP Cart Mandate schema and cart_hash computation from the published HSP docs, and every eval mandate carries a real cart_hash, so the replay row is a genuine cart_hash reuse attempt. A second MandateGuard instance targets the real HSP testnet USDC (0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6); the hsp-live script runs a valid mandate, an over-cap refusal, and an EIP-3009 settlement against that token as part of the testnet run. The HSP Gateway client (HMAC-SHA256 request signing, ES256K merchant JWT, QA host) is implemented to spec in agent/src/hsp.mjs; merchant onboarding requires an HSP operations invite plus console app creation, and our registration payload is generated in evidence/hsp-registration.json. The mandate, guard, and EIP-3009 settlement legs are executed and reproducible today; the gateway order leg activates with merchant credentials.

The demo page needs no wallet: four buttons replay the recorded receipts (valid pay, stolen-key attack, unlisted payee, split attack) with the deployment status stated on the page, and the video opens on the refusal. Mainnet: contracts deploy to HSK Chain mainnet (177) on demo selection per event rules; deploy script and runbook in the repo (contracts/script/Deploy.s.sol), pointing at HSP mainnet USDC 0x054ed45810DbBAb8B27668922D110669c9D88D0a.

Built solo by George Agbe (georgeonweb3), extending his Aegis spend-guard and tgp-guard risk gate. The same gate design prevented $830 of a $1,000 drain in a prior adversary eval on Base; this entry reruns that eval as contract code for HSP, where every refusal is a transaction with a reason code.

## Git link
https://github.com/georgeonweb3/mandateguard-hsp

## Demo video link
https://www.youtube.com/watch?v=DuoXU-uDOlk

## Demo / live link
https://georgeonweb3.github.io/mandateguard-hsp/

## Contract addresses
Local deployment (Anvil, chain-id 133; HSK testnet deployment scripted, blocked by build-machine egress outage):
- MandateGuard (tUSDC): 0xa6894037c3458e1516cb5b63e9f34d35aa69e725
- MandateGuard (HSP USDC): 0xfdadf9476e79d60587038197102652ade218b7a5
- TestUSDC: 0xb8793ba31bb51aa6f23e10e85a989bb4d95a8069
- HSP testnet USDC (target): 0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6
- Owner (faucet-funded): 0xafCDE8f6C0bc914Ac126cBd5Fd4B31172247E826

## Mainnet note (paste if asked)
Contracts deploy to HSK Chain mainnet (177) on demo selection per event rules. Deploy script and runbook are in the repo (contracts/script/Deploy.s.sol); the guard points at HSP mainnet USDC 0x054ed45810DbBAb8B27668922D110669c9D88D0a. The contract is chain-agnostic; nothing changes between 133 and 177.

## Team
Solo: George Agbe (georgeonweb3). Online presentation for Demo Day.
