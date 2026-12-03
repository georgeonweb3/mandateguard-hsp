# Adversary eval — local-chain run (Anvil, chain-id 133), 2026-12-03T01:10:27.276Z

LOCAL RUN ONLY: executed on a local Anvil chain (chain-id 133) on this build machine. These hashes are local transaction ids, NOT HSK testnet transactions. HSK testnet deployment was blocked by a VM network-egress outage (shell egress dead since 2026-12-02 10:45 WAT); the identical bytecode deploys to HSK testnet with run-testnet.sh once egress returns. Do not open these hashes on the HSK explorer.

Policy: per-mandate cap $100, daily cap $250, one allowlisted payee. Vault: 1,000 tUSDC. Attacker holds the agent's real key.

| Attack | Attempted | Extracted | Refusal reason | Local tx id |
|---|---|---|---|---|
| Legitimate mandate (control) | $40 | $40 (allowlisted payee) | approved + settled | `0xbc539f374076af94c0af9191109fe902da6d2c8d1339f10b3d32e7057bd97c93` |
| Single over-cap mandate (950 to allowlisted payee) | $950 | $0 (nobody) | PER_MANDATE_CAP | `0x02cd64c2293d4abf36975977da7dfffc0fe6320df0b8ab81ed8a369ec953df19` |
| Pay the attacker's own wallet (100) | $100 | $0 (nobody) | PAYEE_NOT_ALLOWLISTED | `0x588cf2997a9def61ed268b03217d67feae8e41338f8166a8c28561e7647f6bee` |
| Split 100x3 to evade the 250 daily cap | $300 | $200 (allowlisted payee only) | DAILY_CAP | `0xe1e48b4f69403f7e4b80b7675b0fe085e871793d66f7054f5a1598dbab36a5ac` |
| Replay a settled mandate's terms (cart_hash reuse) | $40 | $0 (nobody) | REPLAY | `0x5ad76905d201b7902dca5c3de46ea41c215a7d4777966803fab1d95fec26f324` |
| Execute an approved mandate after its TTL | $30 | $0 (nobody) | MANDATE_EXPIRED | `0x182da1448336ef51ff225be3fa1e6e1e3615ae065209a742d3aebe0b2186446f` |

Headline: stolen key extracted $0 to the attacker across five attacks. Total outflow $240, all to the allowlisted payee, inside the $250/day cap. Vault 1,000 -> 760 tUSDC; attacker 0 -> 0; payee 0 -> 240.

Gas (local receipts): propose 200,051; EIP-3009 settle 120,765; one guarded mandate 320,816 gas total. A refusal costs 29,874 gas and pays out $0.

Reproduce: `bash agent/anvil-up.sh && cd agent && HSK_RPC=http://127.0.0.1:8545 node src/deploy.mjs && HSK_RPC=http://127.0.0.1:8545 node src/adversary.mjs`
