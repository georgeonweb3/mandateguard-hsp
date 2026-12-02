# MandateGuard demo video — edit plan

Diagnose: hackathon product demo for HSK Chain Horizon judges (Track 2). Platform: DoraHacks submission video (YouTube unlisted), 16:9. Audience: judges skimming many entries; must land the adversary number in the first 10 seconds. Tone: confident, receipts-first. Length: 2:10-2:20 (brief cap 3:00). Key message: the refusal is a transaction; a stolen key extracts $0.

Style framework: ad/product demo (punchy, text-heavy, proof early) with code-motion terminal receipts. Chosen over a screen-recorded walkthrough because judges need the number and the refusal visual immediately; the live demo page carries the interactive proof.

## Overall strategy
Open on the refusal (strongest frame first, no logo intro). Problem in one bar chart. Architecture in one animated line. Valid payment settles. Five attacks build a table row by row. Close on HSP depth + mainnet path + links. Every number on screen comes from evidence/adversary-eval.json and evidence/hsp-live.json; the generator re-renders from those files so testnet hashes swap in with one command.

## Hook (0:00-0:06)
Black frame. Red REFUSED stamp scales in with a hit. Text: "$950 attempted. $0 extracted." MandateRefused tx hash types in below. VO: "This is a stolen agent key trying to drain a thousand-dollar vault. The chain said no."

## Timestamped timeline
- 0:00-0:06 Hook: refusal stamp + tx hash.
- 0:06-0:22 Problem: prompt-only agent drains $990 of $1,000 (bar fills red); gated agent $160 (bar stops). VO names the prior eval.
- 0:22-0:48 Architecture: three panels light up in sequence (Agent proposes → MandateGuard decides → EIP-3009 settles). cart_hash binding callout: "terms hashed the HSP way: SHA-256 of canonical JSON."
- 0:48-1:18 Valid mandate: Cart Mandate card ($40, payee, expiry) → risk gate ALLOW ticks → MandateApproved stamp (green) → EIP-3009 settle receipt with tx hash. Counter: payee balance 0 → $40.
- 1:18-2:00 Five attacks: table rows stamp in one per beat (over-cap, unlisted payee, split, replay, expired), each with attempted/extracted/reason/tx. Split row shows 100+100 settle then third refused. Headline slam: "$0 to the attacker."
- 2:00-2:18 HSP depth + close: real HSP testnet USDC guard addresses, gateway client note, mainnet-on-selection line. End card: hook line, demo URL, repo.

## Cuts, transitions, zooms
Hard cuts on VO beat boundaries. Stamp scale-in (120% → 100%, 6 frames) with 2-frame shake on refusals. Slow push-in (1.00 → 1.04) on architecture and table scenes. Bar chart grows over 20 frames. Tx hashes type in monospace at 40 chars/sec. No dissolves except 4-frame fade to end card.

## Captions
Phrase-timed bottom captions from the VO script (word-share bounds per line, house method). Key numbers highlighted in accent color (red for refusals, green for settles). Max two lines, never full paragraphs.

## B-roll / visuals
All code-drawn (PIL): terminal-style receipt cards, mandate card, table, stamps. No stock footage; receipts are the visuals. Explorer-style tx chips under each event.

## Color grade
Clean product contrast: near-black blue background (#0B0F14), white text, green #1F9D66 settles, red #C0392B refusals, amber #B7791F split. Matches demo page.

## Music & sound design
Low synth pulse bed (ffmpeg lavfi, -28 LUFS under VO). Stamp hit (sine thump + noise burst) on every refusal. Soft tick on approvals. Whoosh on scene cuts. Deliberate silence 0.4s before the "$0 to the attacker" slam.

## Export specs
1920x1080, 30fps, H.264 + AAC, loudnorm -16 LUFS integrated, true peak ≤ -1.5 dBTP. VO: Piper en_US-lessac-medium. File: video/mandateguard-demo.mp4.

## Retention notes
Number in first 6 seconds. A new visual event every 3-5 seconds (stamp, tick, counter, row). Table completes by 2:00 so a judge who stops early still saw the eval. End card holds links for 4 seconds.
