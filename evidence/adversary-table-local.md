| Attack | Attempted | Extracted | Refusal reason | Transaction |
|---|---|---|---|---|
| Legitimate mandate (control) | $40 | $40 (allowlisted payee) | approved + settled | [0x6a7d9c56...](https://testnet-explorer.hskchain.net/tx/0x6a7d9c56f259a9e64fc10d12cc1d936ac2a6e7d10d55c9fa7755e684a68f3623) |
| Single over-cap mandate (950 to allowlisted payee) | $950 | $0 (nobody) | PER_MANDATE_CAP | [0xd0d83002...](https://testnet-explorer.hskchain.net/tx/0xd0d830023ec822bea14155fa69d183d714173a69c573b7472fb1dd4208db4b6b) |
| Pay the attacker's own wallet (100) | $100 | $0 (nobody) | PAYEE_NOT_ALLOWLISTED | [0x6286100c...](https://testnet-explorer.hskchain.net/tx/0x6286100ca8f09418bc924dbb2cbdf4bbb1b5dce71222532e7f1a10f73f8a2b4d) |
| Split 100x3 to evade the 250 daily cap | $300 | $200 (allowlisted payee only) | DAILY_CAP | [0xd1cf0644...](https://testnet-explorer.hskchain.net/tx/0xd1cf0644cf9a99703276f2c6f13e17dbd9e86ad6d8dc7d88824755a619ec8395) |
| Replay a settled mandate's terms (cart_hash reuse) | $40 | $0 (nobody) | REPLAY | [0xbf3d302d...](https://testnet-explorer.hskchain.net/tx/0xbf3d302d513406bf45aeb8c1deeb30d342d755aa5d9c8f4930309cdc4425cff1) |
| Execute an approved mandate after its TTL | $30 | $0 (nobody) | MANDATE_EXPIRED | [0xc2e5ae54...](https://testnet-explorer.hskchain.net/tx/0xc2e5ae548d793dd69211c14782b592a140e80368d3818d25cc08d9fbea917c4b) |
