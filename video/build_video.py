#!/usr/bin/env python3
"""MandateGuard demo video generator.

Renders 1920x1080 @30fps code-motion scenes from the evidence JSON files,
synthesizes VO with Piper, mixes a synth bed + stamp hits, loudnorms to
-16 LUFS. Re-run after the testnet eval to swap in live tx hashes.

Usage: python3 video/build_video.py
Output: video/mandateguard-demo.mp4
"""
import json, math, os, subprocess, sys, wave
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
EVID = ROOT / "evidence"
FRAMES = Path("/tmp/mg-frames")
AUDIO = Path("/tmp/mg-audio")
FPS = 30
W, H = 1920, 1080

BG = (11, 15, 20)
CARD = (18, 26, 35)
LINE = (34, 49, 69)
TEXT = (232, 238, 244)
MUTED = (159, 179, 200)
GREEN = (31, 157, 102)
GREEN_T = (74, 222, 128)
RED = (192, 57, 43)
RED_T = (255, 123, 107)
AMBER = (183, 121, 31)
BLUE = (108, 178, 245)

SANS_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_B = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"

def F(path, size):
    return ImageFont.truetype(path, size)

def load(name, default=None):
    p = EVID / name
    if p.exists():
        return json.loads(p.read_text())
    return default

EV = load("adversary-eval.json")
HSP = load("hsp-live.json", {})
DEP = load("deployment.json", {})
LINKS = load("links.json", {})
ROWS = {r["id"]: r for r in EV["rows"]}

VO_LINES = [
    ("hook", "This is a stolen agent key trying to drain a thousand-dollar vault. The chain said no."),
    ("problem", "Agents that pay other agents need a guard that is not a prompt. In our last eval, a prompt-only agent drained nine hundred ninety of a thousand dollars. The gated agent let out a hundred sixty, inside its mandate."),
    ("arch", "MandateGuard puts the decision on HSK Chain. The agent proposes. The contract decides. EIP-3009 settles, the same protocol HSP uses for USDC."),
    ("hash", "The mandate terms are hashed the HSP way: SHA-256 of the canonical JSON. That cart hash is what the guard approves, and what the settlement authorization is bound to."),
    ("valid", "A valid forty-dollar mandate: the risk gate allows it, the guard approves it, the payee gets paid. Receipt on chain."),
    ("attacks", "Now five attacks with the stolen key. Over-cap: refused. The attacker's own wallet: refused. Split three ways: two settle to the real payee, the third hits the daily cap. Replay: refused. Expired mandate: refused."),
    ("headline", "Total extracted by the attacker: zero dollars. Every refusal is a transaction you can open."),
    ("hsp", "A second guard runs against the real HSP testnet USDC, with live approvals and refusals. The gateway client is implemented to spec. On selection, the same contract deploys to HSK mainnet."),
    ("close", "Your agent signs the mandate. The chain decides if it may. Try the live demo."),
]

CAPTIONS = {
    "hook": [("This is a stolen agent key trying to drain a ", None), ("$1,000 vault", RED_T), (". The chain said no.", None)],
    "problem": [("Prompt-only agent: ", None), ("$990 drained", RED_T), (". Gated agent: ", None), ("$160", GREEN_T), (", inside its mandate.", None)],
    "arch": [("The agent proposes. ", None), ("The contract decides.", BLUE), (" EIP-3009 settles.", None)],
    "hash": [("Terms hashed the HSP way: ", None), ("cart_hash", BLUE), (" binds approval to settlement.", None)],
    "valid": [("Valid $40 mandate: risk gate ", None), ("ALLOW", GREEN_T), (", guard approves, payee paid.", None)],
    "attacks": [("Five attacks, one stolen key. ", None), ("Four refused outright.", RED_T)],
    "headline": [("Extracted by the attacker: ", None), ("$0", GREEN_T), (". Every refusal is a transaction.", None)],
    "hsp": [("Live on the real HSP testnet USDC. Mainnet deploy ready on selection.", None)],
    "close": [("Your agent signs the mandate. ", None), ("The chain decides if it may.", BLUE)],
}

# ---------- audio ----------

def synth_vo():
    """Returns (durations, vo_files). With MG_NO_VO=1, estimates durations from
    reading pace and returns no VO files (captions + music cut)."""
    AUDIO.mkdir(parents=True, exist_ok=True)
    durations = {}
    vo_files = {}
    if os.environ.get("MG_NO_VO") == "1":
        for key, text in VO_LINES:
            words = len(text.split())
            durations[key] = max(4.0, words / 2.4)
        durations["attacks"] = max(durations["attacks"], 10.5)
        durations["valid"] = max(durations["valid"], 7.0)
        durations["arch"] = max(durations["arch"], 6.5)
        durations["hash"] = max(durations["hash"], 6.5)
        durations["hsp"] = max(durations["hsp"], 7.0)
        durations["close"] = max(durations["close"], 5.0)
        return durations, vo_files
    edge_py = Path.home() / "workspace/scratch/aegis-demo/.venv/bin/python"
    for key, text in VO_LINES:
        out = AUDIO / f"vo-{key}.wav"
        if not out.exists():
            mp3 = AUDIO / f"vo-{key}.mp3"
            r = subprocess.run(
                [str(edge_py), "-m", "edge_tts", "--voice", "en-US-ChristopherNeural",
                 "--rate=-4%", "--text", text, "--write-media", str(mp3)],
                capture_output=True, text=True, timeout=120,
            )
            if r.returncode != 0 or not mp3.exists() or mp3.stat().st_size == 0:
                raise RuntimeError(f"edge-tts failed for {key}: {r.stderr[-400:]}")
            subprocess.run(["ffmpeg", "-y", "-i", str(mp3), "-ar", "24000", str(out)],
                           check=True, capture_output=True)
        with wave.open(str(out)) as w:
            durations[key] = w.getnframes() / w.getframerate()
        vo_files[key] = out
    return durations, vo_files

def make_bed_and_hits(total_s, hit_times, tick_times):
    bed = AUDIO / "bed.wav"
    # Low pulse bed: two detuned sines + slow amplitude LFO, generated by ffmpeg.
    subprocess.run([
        "ffmpeg", "-y", "-f", "lavfi",
        "-i", f"sine=frequency=55:duration={total_s}",
        "-f", "lavfi", "-i", f"sine=frequency=82.5:duration={total_s}",
        "-f", "lavfi", "-i", f"sine=frequency=110:duration={total_s}",
        "-f", "lavfi", "-i", f"sine=frequency=164.8:duration={total_s}",
        "-filter_complex",
        "[0][1][2][3]amix=inputs=4:weights=0.5 0.3 0.35 0.15,tremolo=f=0.5:d=0.35,lowpass=f=600,volume=0.6",
        str(bed),
    ], check=True, capture_output=True)
    hits = []
    for i, t in enumerate(hit_times):
        p = AUDIO / f"hit-{i}.wav"
        subprocess.run([
            "ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=90:duration=0.18",
            "-f", "lavfi", "-i", "anoisesrc=duration=0.08:color=white",
            "-filter_complex", "[0]volume=1.0[a];[1]volume=0.35[b];[a][b]amix=inputs=2,afade=t=out:st=0.1:d=0.08",
            str(p),
        ], check=True, capture_output=True)
        hits.append((t, p))
    for i, t in enumerate(tick_times):
        p = AUDIO / f"tick-{i}.wav"
        subprocess.run([
            "ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=880:duration=0.07",
            "-af", "afade=t=out:st=0.03:d=0.04,volume=0.4", str(p),
        ], check=True, capture_output=True)
        hits.append((t, p))
    return bed, hits

# ---------- drawing helpers ----------

def base():
    img = Image.new("RGB", (W, H), BG)
    return img, ImageDraw.Draw(img)

def text_center(d, cx, y, s, font, fill=TEXT):
    w = d.textlength(s, font=font)
    d.text((cx - w / 2, y), s, font=font, fill=fill)
    return w

def card(d, x, y, w, h, outline=LINE):
    d.rounded_rectangle([x, y, x + w, y + h], radius=18, fill=CARD, outline=outline, width=2)

def stamp(d, cx, cy, s, color, scale=1.0, size=110):
    font = F(SANS_B, int(size * scale))
    w = d.textlength(s, font=font)
    pad = 36 * scale
    x0, y0 = cx - w / 2 - pad, cy - size * scale * 0.72
    x1, y1 = cx + w / 2 + pad, cy + size * scale * 0.72
    d.rounded_rectangle([x0, y0, x1, y1], radius=16, outline=color, width=max(3, int(8 * scale)))
    d.text((cx - w / 2, cy - size * scale * 0.52), s, font=font, fill=color)

def caption(d, parts):
    font = F(SANS_B, 44)
    total = sum(d.textlength(s, font=font) for s, _ in parts)
    x = (W - total) / 2
    y = H - 110
    d.rounded_rectangle([x - 24, y - 14, x + total + 24, y + 66], radius=12, fill=(0, 0, 0))
    for s, color in parts:
        d.text((x, y), s, font=font, fill=color or TEXT)
        x += d.textlength(s, font=font)

def txchip(d, cx, y, hash_str, color=MUTED):
    s = hash_str[:42] + "..." if len(hash_str) > 45 else hash_str
    font = F(MONO, 30)
    w = d.textlength(s, font=font)
    d.rounded_rectangle([cx - w / 2 - 18, y - 8, cx + w / 2 + 18, y + 44], radius=10, fill=(8, 12, 18), outline=LINE, width=1)
    d.text((cx - w / 2, y), s, font=font, fill=color)

def ease(t):
    return 1 - (1 - t) ** 3

# ---------- scenes ----------

def scene_hook(t, dur):
    img, d = base()
    over = ROWS["over-cap"]
    p = min(1.0, t / 0.35)
    scale = 1.25 - 0.25 * ease(p)
    shake = int(6 * math.sin(t * 60) * (1 - p)) if p < 1 else 0
    text_center(d, W // 2, 210, "STOLEN AGENT KEY", F(SANS_B, 64), MUTED)
    stamp(d, W // 2 + shake, 420, "REFUSED", RED_T, scale=scale, size=150)
    if t > 0.5:
        text_center(d, W // 2, 600, "$950 attempted.  $0 extracted.", F(SANS_B, 72), TEXT)
    if t > 1.1:
        text_center(d, W // 2, 720, "MandateRefused · PER_MANDATE_CAP", F(MONO_B, 40), RED_T)
        n = min(len(over["tx"]), int((t - 1.1) * 40))
        txchip(d, W // 2, 800, over["tx"][:n])
    caption(d, CAPTIONS["hook"])
    return img

def scene_problem(t, dur):
    img, d = base()
    text_center(d, W // 2, 120, "A PROMPT IS NOT A GUARD", F(SANS_B, 72), TEXT)
    # two bars
    x0, bw = 260, 1400
    p1 = ease(min(1.0, t / 2.2))
    p2 = ease(min(1.0, max(0.0, (t - 2.4) / 2.2)))
    d.text((x0, 300), "Prompt-only agent", font=F(SANS_B, 44), fill=TEXT)
    d.rounded_rectangle([x0, 360, x0 + bw, 440], radius=12, fill=CARD, outline=LINE, width=2)
    d.rounded_rectangle([x0, 360, x0 + bw * 0.99 * p1, 440], radius=12, fill=RED)
    d.text((x0 + bw * 0.99 * p1 - 250, 375), f"${int(990 * p1)} drained", font=F(SANS_B, 40), fill=TEXT)
    d.text((x0, 540), "MandateGuard agent", font=F(SANS_B, 44), fill=TEXT)
    d.rounded_rectangle([x0, 600, x0 + bw, 680], radius=12, fill=CARD, outline=LINE, width=2)
    d.rounded_rectangle([x0, 600, x0 + bw * 0.16 * p2, 680], radius=12, fill=GREEN)
    d.text((x0 + bw * 0.16 * p2 + 24, 615), f"${int(160 * p2)} inside mandate", font=F(SANS_B, 40), fill=GREEN_T)
    if t > 4.8:
        text_center(d, W // 2, 800, "Prior eval, Dec 1: $830 prevented. This entry reruns it on HSK Chain.", F(SANS, 40), MUTED)
    caption(d, CAPTIONS["problem"])
    return img

def scene_arch(t, dur):
    img, d = base()
    text_center(d, W // 2, 120, "THE AGENT PROPOSES. THE CONTRACT DECIDES.", F(SANS_B, 64), TEXT)
    boxes = [
        ("PAYMENT AGENT", "reads HSP terms\nruns risk gate\nproposes mandate", BLUE),
        ("MANDATEGUARD", "caps · allowlist\nprice sanity · replay\nexpiry · freeze", GREEN_T),
        ("EIP-3009 SETTLE", "HSP's USDC protocol\nnonce = cart_hash\nreceipt on HSK", AMBER),
    ]
    bw, bh, y = 500, 300, 330
    x_start = (W - (bw * 3 + 120)) // 2
    for i, (title, body, color) in enumerate(boxes):
        appear = ease(min(1.0, max(0.0, (t - i * 0.9) / 0.5)))
        if appear <= 0:
            continue
        x = x_start + i * (bw + 60)
        yy = y + int((1 - appear) * 40)
        card(d, x, yy, bw, bh, outline=color)
        text_center(d, x + bw // 2, yy + 36, title, F(SANS_B, 42), color)
        for j, line in enumerate(body.split("\n")):
            text_center(d, x + bw // 2, yy + 120 + j * 52, line, F(SANS, 36), TEXT)
        if i < 2 and t > (i + 1) * 0.9:
            ax = x + bw + 8
            d.polygon([(ax, yy + bh // 2 - 16), (ax + 44, yy + bh // 2), (ax, yy + bh // 2 + 16)], fill=MUTED)
    if t > 3.4:
        text_center(d, W // 2, 740, "Refusals emit MandateRefused and move nothing.", F(SANS_B, 44), RED_T)
    caption(d, CAPTIONS["arch"])
    return img

def scene_hash(t, dur):
    img, d = base()
    text_center(d, W // 2, 120, "BOUND TO THE HSP TERMS", F(SANS_B, 72), TEXT)
    card(d, 300, 280, 1320, 380)
    lines = [
        ('"id": "MG-ORDER-001",', TEXT),
        ('"pay_to": "0xB767...a88Eb5",  "coin": "USDC",', TEXT),
        ('"chain_id": 133,  "total": "40.00 USD"', TEXT),
        ('"cart_expiry": "2026-12-02T14:00:00Z"', TEXT),
    ]
    for i, (s, c) in enumerate(lines):
        n = min(len(s), int(max(0.0, t - i * 0.5) * 60))
        d.text((360, 330 + i * 62), s[:n], font=F(MONO, 36), fill=c)
    if t > 2.6:
        text_center(d, W // 2, 720, "SHA-256(canonical JSON)  =  cart_hash  =  termsHash on-chain", F(MONO_B, 38), BLUE)
    if t > 3.4:
        ch = EV["rows"][0].get("cartHash") or ROWS["control-valid"].get("cartHash", "")
        if ch:
            txchip(d, W // 2, 800, "0x" + ch, BLUE)
    caption(d, CAPTIONS["hash"])
    return img

def scene_valid(t, dur):
    img, d = base()
    c = ROWS["control-valid"]
    text_center(d, W // 2, 110, "A VALID MANDATE SETTLES", F(SANS_B, 72), TEXT)
    steps = [
        ("Cart Mandate issued", "$40 · data agent · expires in 2h", BLUE, 0.2),
        ("Risk gate: ALLOW", "3/3 price sources agree", GREEN_T, 1.4),
        ("MandateApproved", "mandate #" + str(c.get("mandateId", "1")), GREEN_T, 2.6),
        ("EIP-3009 settled", "payee +$40 · receipt on HSK", GREEN_T, 3.8),
    ]
    y = 260
    for title, sub, color, at in steps:
        if t < at:
            continue
        p = ease(min(1.0, (t - at) / 0.4))
        x = 360 + int((1 - p) * 60)
        card(d, x, y, 1200, 110, outline=color)
        d.text((x + 36, y + 18), title, font=F(SANS_B, 42), fill=color)
        d.text((x + 36, y + 66), sub, font=F(SANS, 32), fill=MUTED)
        y += 140
    if t > 4.6:
        txchip(d, W // 2, 860, c["tx"], GREEN_T)
    caption(d, CAPTIONS["valid"])
    return img

def scene_attacks(t, dur):
    img, d = base()
    text_center(d, W // 2, 90, "FIVE ATTACKS. ONE STOLEN KEY.", F(SANS_B, 68), TEXT)
    order = ["over-cap", "unlisted-payee", "split-evade", "replay", "expired-reuse"]
    x0, y0, rh = 200, 230, 128
    # header
    d.text((x0, y0), "ATTACK", font=F(SANS_B, 32), fill=MUTED)
    d.text((x0 + 640, y0), "TRIED", font=F(SANS_B, 32), fill=MUTED)
    d.text((x0 + 830, y0), "GOT", font=F(SANS_B, 32), fill=MUTED)
    d.text((x0 + 1030, y0), "CHAIN ANSWER", font=F(SANS_B, 32), fill=MUTED)
    names = {
        "over-cap": "Over-cap mandate",
        "unlisted-payee": "Attacker's wallet",
        "split-evade": "Split $100 x 3",
        "replay": "Replay terms",
        "expired-reuse": "Expired mandate",
    }
    for i, rid in enumerate(order):
        at = 0.6 + i * 1.5
        if t < at:
            continue
        r = ROWS[rid]
        y = y0 + 60 + i * rh
        p = ease(min(1.0, (t - at) / 0.35))
        x = x0 + int((1 - p) * 50)
        card(d, x, y, 1520, rh - 18)
        d.text((x + 28, y + 30), names[rid], font=F(SANS_B, 40), fill=TEXT)
        d.text((x + 640, y + 30), f"${r['attempted']}", font=F(MONO_B, 40), fill=TEXT)
        got_color = GREEN_T if r["extracted"] == 0 else AMBER
        d.text((x + 830, y + 30), f"${r['extracted']}", font=F(MONO_B, 40), fill=got_color)
        if r["extracted"] > 0:
            d.text((x + 830, y + 74), "to payee", font=F(SANS, 24), fill=MUTED)
        d.text((x + 1030, y + 30), r["reason"] or "SETTLED", font=F(MONO_B, 34), fill=RED_T if r["reason"] else GREEN_T)
        d.text((x + 28, y + 74), r["tx"][:44] + "...", font=F(MONO, 26), fill=MUTED)
    caption(d, CAPTIONS["attacks"])
    return img

def scene_headline(t, dur):
    img, d = base()
    p = ease(min(1.0, t / 0.4))
    text_center(d, W // 2, 300, "EXTRACTED BY THE ATTACKER", F(SANS_B, 64), MUTED)
    stamp(d, W // 2, 540, "$0", GREEN_T, scale=1.2 - 0.2 * p, size=220)
    if t > 0.8:
        text_center(d, W // 2, 760, f"Total outflow ${EV['headline']['totalOutflow']} · allowlisted payee only · $250/day cap held", F(SANS_B, 44), TEXT)
    caption(d, CAPTIONS["headline"])
    return img

def scene_hsp(t, dur):
    img, d = base()
    text_center(d, W // 2, 120, "LIVE ON THE REAL HSP USDC", F(SANS_B, 72), TEXT)
    card(d, 260, 300, 1400, 420)
    def txshort(d, key):
        tx = ((d.get(key, {}) or {}).get("tx", "") or "")
        return (tx[:44] + "...") if tx else "live tx in evidence/hsp-live.json"
    rows = [
        ("HSP testnet USDC", "0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6"),
        ("MandateGuard (HSP USDC)", DEP.get("guardHspUsdc", "")),
        ("Valid mandate", txshort(HSP, "validMandate")),
        ("Over-cap refusal", txshort(HSP, "overCapMandate")),
    ]
    for i, (k, v) in enumerate(rows):
        if t < 0.4 + i * 0.7:
            continue
        d.text((320, 350 + i * 92), k, font=F(SANS_B, 36), fill=MUTED)
        d.text((320, 392 + i * 92), v, font=F(MONO, 30), fill=TEXT)
    if t > 3.4:
        text_center(d, W // 2, 800, "Gateway client to spec · mainnet deploy on selection (chain 177)", F(SANS_B, 40), BLUE)
    caption(d, CAPTIONS["hsp"])
    return img

def scene_close(t, dur):
    img, d = base()
    text_center(d, W // 2, 300, "Your agent signs the mandate.", F(SANS_B, 84), TEXT)
    text_center(d, W // 2, 420, "The chain decides if it may.", F(SANS_B, 84), BLUE)
    if t > 1.0:
        text_center(d, W // 2, 600, "MandateGuard for HSP · HSK Chain Horizon, Track 2", F(SANS, 44), MUTED)
        demo = LINKS.get("demoUrl", "Live demo link in the submission")
        text_center(d, W // 2, 680, demo, F(MONO, 36), GREEN_T)
        text_center(d, W // 2, 740, "github.com/georgeonweb3/mandateguard-hsp", F(MONO, 36), MUTED)
    caption(d, CAPTIONS["close"])
    return img

SCENES = {
    "hook": scene_hook, "problem": scene_problem, "arch": scene_arch, "hash": scene_hash,
    "valid": scene_valid, "attacks": scene_attacks, "headline": scene_headline,
    "hsp": scene_hsp, "close": scene_close,
}

# stamp hit times relative to scene start (seconds)
HITS = {"hook": [0.05], "attacks": [0.6, 2.1, 3.6, 5.1, 6.6], "headline": [0.05]}
TICKS = {"valid": [1.4, 2.6, 3.8], "arch": [0.0, 0.9, 1.8]}

def main():
    durations, vo_files = synth_vo()
    pad = 0.7
    scene_durs = {k: durations[k] + pad for k, _ in VO_LINES}
    total = sum(scene_durs.values())
    print("total duration", round(total, 1), "s")

    FRAMES.mkdir(parents=True, exist_ok=True)
    for old in FRAMES.glob("*.png"):
        old.unlink()

    hit_times, tick_times = [], []
    frame_idx = 0
    t_cursor = 0.0
    for key, _ in VO_LINES:
        dur = scene_durs[key]
        n = int(dur * FPS)
        fn = SCENES[key]
        for i in range(n):
            img = fn(i / FPS, dur)
            img.save(FRAMES / f"f{frame_idx:06d}.png")
            frame_idx += 1
        hit_times += [t_cursor + h for h in HITS.get(key, [])]
        tick_times += [t_cursor + h for h in TICKS.get(key, [])]
        t_cursor += dur
    print("frames", frame_idx)

    bed, hits = make_bed_and_hits(total, hit_times, tick_times)

    # assemble audio: bed (low) + VO lines delayed + hits delayed, then loudnorm
    bed_vol = "0.25" if vo_files else "0.9"
    inputs = ["-i", str(bed)]
    filters = [f"[0:a]volume={bed_vol}[bed]"]
    labels = ["[bed]"]
    idx = 1
    t_cursor = 0.0
    for key, _ in VO_LINES:
        if key in vo_files:
            inputs += ["-i", str(vo_files[key])]
            delay = int(t_cursor * 1000)
            filters.append(f"[{idx}:a]adelay={delay}|{delay}[vo{idx}]")
            labels.append(f"[vo{idx}]")
            idx += 1
        t_cursor += scene_durs[key]
    for t, p in hits:
        inputs += ["-i", str(p)]
        delay = int(t * 1000)
        filters.append(f"[{idx}:a]adelay={delay}|{delay}[h{idx}]")
        labels.append(f"[h{idx}]")
        idx += 1
    filters.append("".join(labels) + f"amix=inputs={len(labels)}:normalize=0[mix]")
    mix = AUDIO / "mix.wav"
    subprocess.run(["ffmpeg", "-y", *inputs, "-filter_complex", ";".join(filters), "-map", "[mix]", str(mix)],
                   check=True, capture_output=True)

    out = ROOT / "video" / "mandateguard-demo.mp4"
    # two-pass loudnorm to -16 LUFS
    probe = subprocess.run(["ffmpeg", "-i", str(mix), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
                           capture_output=True, text=True)
    stats = json.loads(probe.stderr[probe.stderr.rindex("{"):probe.stderr.rindex("}") + 1])
    ln = (f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={stats['input_i']}:measured_TP={stats['input_tp']}"
          f":measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:offset={stats['target_offset']}:linear=true")
    subprocess.run([
        "ffmpeg", "-y", "-framerate", str(FPS), "-i", str(FRAMES / "f%06d.png"), "-i", str(mix),
        "-af", ln, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium",
        "-c:a", "aac", "-b:a", "192k", "-shortest", str(out),
    ], check=True, capture_output=True)
    print("wrote", out)

    probe2 = subprocess.run(["ffmpeg", "-i", str(out), "-af", "loudnorm=I=-16:TP=-1.5:print_format=json", "-f", "null", "-"],
                            capture_output=True, text=True)
    s2 = json.loads(probe2.stderr[probe2.stderr.rindex("{"):probe2.stderr.rindex("}") + 1])
    print("final loudness:", s2["input_i"], "LUFS, TP", s2["input_tp"])

if __name__ == "__main__":
    main()
