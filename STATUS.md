# MandateGuard — status at handoff (Dec 2, ~11:15 WAT)

Deadline: Dec 3 04:00 UTC (05:00 WAT). Submit by 04:30 WAT.

## Done and verified
- Contracts: MandateGuard + TestUSDC (full EIP-3009). `forge test`: 24/24 green.
- Full local run on Anvil (chain 133): deploy + five-attack eval + EIP-3009 settlement.
  Result: control $40 settled; over-cap PER_MANDATE_CAP $0; unlisted payee
  PAYEE_NOT_ALLOWLISTED $0; split $100x3 → $200 to allowlisted payee, third DAILY_CAP;
  replay REPLAY $0; expired MANDATE_EXPIRED $0. Attacker extracted $0; total outflow $240
  (cap $250/day). Evidence: evidence/adversary-eval-local.json (Anvil hashes, not public).
- Agent: HSP cart_hash binding, tgp-guard risk gate, EIP-3009 settle, adversary eval,
  HSP-USDC live script, gateway client (HMAC + ES256K JWT) — all written and exercised locally.
- Demo page: built (demo/dist/index.html), JS parses, config injects from evidence.
- Video: video/mandateguard-demo.mp4 — 98.3s, 1920x1080@30, -16.01 LUFS, TP -2.54,
  frame-checked (hook/arch/attacks/hsp). Captions + music cut (no VO: edge-tts blocked by
  dead egress; VO re-render is one command when egress returns). NOTE: this cut shows local
  Anvil addresses/hashes; re-render after the testnet run (run-testnet.sh does it).
- README: rewritten with {{TOKEN}} slots; agent/src/fill-readme.mjs fills from evidence.
- DoraHacks fields: submission/dorahacks-fields.md (paste-ready; [FILL] slots for links/addresses).
- Panel brief: submission/panel-brief.txt (single paragraph, ~2.9k chars).
- Local git repo committed (49c8cb4). Keys in .env (chmod 600), never printed.

## Blocked: VM shell egress dead since ~10:45 WAT Dec 2
Shell curl/RPC/npm/git all return 000 (proxy unreachable). Browser search/open still works.
This blocks: faucet funding, testnet deploy, testnet eval, HSP-live run, Vercel deploy,
GitHub push, edge-tts VO. Same failure mode as Nov 17; recovered on its own then.

## Parent actions, in order
1. Faucet (browser): https://faucet.hsk.xyz → owner
   0xafCDE8f6C0bc914Ac126cBd5Fd4B31172247E826 claimed Dec 2; drip is 0.1 HSK
   (explorer-verified, tx 0x6ef38a05...), not 1. Agents faucet-funded directly
   (0.1 each); fund-agents.mjs now only tops up shortfalls (0.02) with a 0.03
   owner reserve for deploys.
2. When shell egress returns: `bash run-testnet.sh` in this dir. It funds agents, deploys,
   runs eval + hsp-live, fills README, builds demo, renders VO video, commits.
3. Verify contracts on explorer (Blockscout):
   `forge verify-contract <addr> src/MandateGuard.sol:MandateGuard --verifier blockscout --verifier-url https://testnet-explorer.hskchain.net/api --rpc-url https://testnet.hsk.xyz`
   (same for TestUSDC). Constructor args from evidence/deployment.json.
4. Deploy demo/dist to Vercel (public), open the link, run the stranger test
   (valid pay + three attacks). Write demo URL + video URL into evidence/links.json,
   re-run fill-readme, copy README.filled.md over README.md, commit.
5. GitHub: repo creation via connector is queued in the approval flow ("equivalent write
   already running"); approve it or create github.com/georgeonweb3/mandateguard-hsp in the
   browser, then `git push`. (Local commit ready; final commit after step 2.)
6. Upload video unlisted to YouTube (browser), put URL in evidence/links.json + DoraHacks fields.
7. Run Musehood panel with submission/panel-brief.txt (refresh tx hashes from
   evidence/adversary-eval.json first). Apply fixes if the panel flags any.
8. Paste submission/dorahacks-fields.md into DoraHacks (fill [FILL] slots), submit before
   04:30 WAT Dec 3. Verify the submission page shows the entry.

## If egress never returns before the deadline
Ship what exists: local-eval evidence is labeled Anvil (not public) — do NOT present Anvil
hashes as testnet proof. Fallback submission: repo + video + README with the real-vs-simulated
table stating testnet deployment was blocked by infrastructure, eval methodology + local
receipts in evidence/. Weak but honest; the testnet run takes ~15 minutes once egress is back,
so exhaust egress retries first (probe every 15-20 min: `curl -s -o /dev/null -w %{http_code} https://testnet.hsk.xyz`).

## HSP gateway state (honest)
Merchant onboarding requires an HSP operations invite + console app creation for
app_key/app_secret. Registration payload prepared (evidence/hsp-registration.json, generated
by hsp-live). Gateway client implemented to spec and activates with credentials. The mandate,
guard, and EIP-3009 settlement legs are on-chain without it. README states this plainly.
