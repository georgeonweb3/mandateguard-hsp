#!/bin/bash
# MandateGuard testnet sequence. Run when shell egress is back and the owner
# wallet holds faucet tHSK. Stops on first failure.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.foundry/bin:$PATH"

echo "== egress probe =="
curl -s -m 10 -o /dev/null -w "testnet.hsk.xyz: %{http_code}\n" https://testnet.hsk.xyz || true

echo "== fund agents =="
node agent/src/fund-agents.mjs

echo "== deploy =="
node agent/src/deploy.mjs

echo "== adversary eval =="
node agent/src/adversary.mjs

echo "== hsp live =="
node agent/src/hsp-live.mjs

echo "== fill readme + demo =="
node agent/src/fill-readme.mjs
cp README.filled.md README.md
node demo/build-demo.mjs

echo "== video (VO) =="
python3 video/build_video.py

echo "== commit =="
git add -A
git commit -m "HSK testnet (133) deployment + adversary eval evidence" || true

echo "DONE. Next: Vercel deploy demo/dist, push repo, upload video, paste DoraHacks fields."
