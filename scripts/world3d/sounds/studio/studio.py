#!/usr/bin/env python3
"""S=scripts/world3d/sounds/studio; PY=~/.cache/holota-audio/sa3-venv/bin/python
$PY -I $S/studio.py generate   # neural takes, cached by everything that made them
<earshot-venv>/bin/python -I $S/judge.py      # optional: CLAP picks a take per stage into picks.json (hand-editable)
$PY -I $S/studio.py mix        # every approach as stage files + .shots/sound-proto/studio.html
Needs recorded/timing.ts and the recorded sources to have run first."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from pedalboard import Compressor, Distortion, HighpassFilter, HighShelfFilter, Limiter, LowpassFilter, LowShelfFilter, PeakFilter, Pedalboard, PitchShift, Reverb

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "recorded"))
from render import PROTO, RATE, count, db, decode, fade, find_onset, finish, match_loudness, place, render_layers, repitch  # noqa: E402
from families import LOOPS, SCRIPT, STAGES, STYLE, build_button, build_palette_row, cut_tail, inherit_palette, list_stages, make_loop, save_wave, time_from_impact  # noqa: E402

CACHE = Path.home() / ".cache/holota-audio"
SA3 = CACHE / "stable-audio-3/optimized/mlx"
TAKES = CACHE / "takes"
PICKS = HERE / "picks.json"
RECORD_PALETTES = {"fire": "bonfire", "force": "rift"}
ARMS = {"net-small": "Нейромережа, мала модель", "net-medium": "Нейромережа, середня модель", "records": "Лише записи", "dsp": "Записи + обробка", "hybrid": "Гібрид: записи через нейромережу + обробка"}
LOOP_SECONDS = 3.4
SHOT_PITCHES = (0, 2, -1)


def load(path):
    return json.loads(path.read_text())


def generate_take(model, prompt, seconds, seed, init=None, noise=1.0):
    recipe = [model["dit"], prompt, seconds, seed, noise, hashlib.sha256(init.read_bytes()).hexdigest() if init else None]
    out = TAKES / f"{hashlib.sha256(json.dumps(recipe).encode()).hexdigest()[:16]}.wav"
    if not out.exists():
        extra = ["--init-audio", str(init), "--init-noise-level", str(noise)] if init else []
        command = [sys.executable, "scripts/sa3_mlx.py", "--dit", model["dit"], "--decoder", model["decoder"], "--seconds", str(seconds), "--seed", str(seed), "--prompt", prompt, "--out", str(out), *extra]
        subprocess.run(command, cwd=SA3, check=True, capture_output=True, timeout=600)
        out.with_suffix(".json").write_text(json.dumps(recipe, ensure_ascii=False))
        print(f"{model['dit']:7} seed {seed}  {prompt[:70]}", flush=True)
    return out


def describe_prompt(manifest, family, own):
    return f"{manifest['families'][family]} {own['prompt']}"


def list_takes(manifest, key, family, stage):
    prompt = describe_prompt(manifest, family, manifest["spells"][key][stage])
    return {arm: {seed: generate_take(model, prompt, manifest["seconds"][stage], seed) for seed in manifest["seeds"]} for arm, model in manifest["models"].items()}


def cut_take(sound, stage, own):
    sound = sound / max(np.abs(sound).max(), 1e-9)
    if stage in LOOPS:
        return sound
    sound = sound[find_onset(sound):][:count(own["keep"])]
    return fade(sound, 0.01, own["keep"] * (0.6 if stage == "impact" else 0.3))


def repeat_shots(sound, events):
    return place([((at - events["impacts"][0]) / 1000, repitch(sound, SHOT_PITCHES[shot])) for shot, at in enumerate(events["impacts"])])


def shape_take(sound, stage, own, shots, events):
    sound = cut_take(sound, stage, own)
    return repeat_shots(sound, events) if shots and stage in ("cast", "impact") else sound


def level_stage(mix, stage, target, cut):
    assert len(mix) > count(0.25) and np.abs(mix).max() > 0.001, f"{stage}: silent or almost empty"
    if stage in LOOPS:
        length = count(LOOP_SECONDS)
        tiled = np.tile(mix, (int(np.ceil((length + count(1)) / len(mix))), 1))
        return match_loudness(make_loop(tiled, length), target)
    return finish(cut_tail(mix, cut), target)


def render_records(config, key, stage, events):
    spell = config["spells"][key]
    palettes = config["families"][spell["family"]]["palettes"]
    layers = list_stages(inherit_palette(palettes, RECORD_PALETTES[spell["family"]]), key, spell)[stage]
    return render_layers({"layers": layers, "space": spell["space"]}, time_from_impact(events) if stage == "impact" else events, False)


def run_board(mix, *effects):
    return Pedalboard(list(effects))(mix.T.astype(np.float32), RATE, reset=True).T.astype(np.float64)


def process(mix, stage, low_shelf=3, with_sub=True, grit=True):
    mix = mix / max(np.abs(mix).max(), 1e-9)
    padded = np.concatenate([mix, np.zeros((count(0.6) if stage == "impact" else 0, 2))])
    body = run_board(padded, HighpassFilter(30), LowShelfFilter(150, low_shelf), PeakFilter(350, -3, 0.8), HighShelfFilter(6000, 2))
    crushed = run_board(body, Compressor(-30, 8, 3, 80), Distortion(14))
    mix = body + crushed / max(np.abs(crushed).max(), 1e-9) * db(-10) if grit else body
    if with_sub and stage in ("cast", "impact"):
        weight = run_board(padded, PitchShift(-12), LowpassFilter(160))
        mix = mix + weight / max(np.abs(weight).max(), 1e-9) * db(-6)
    space = [Reverb(room_size=0.55, damping=0.6, wet_level=0.12, dry_level=0.9)] if stage == "impact" else []
    return run_board(mix, Compressor(-14, 3, 15, 150), *space, Limiter(-1))


def write_init(mix, seconds, path):
    tiled = np.tile(mix, (int(np.ceil(count(seconds) / len(mix))), 1))[:count(seconds)]
    save_wave(tiled / max(np.abs(tiled).max(), 1e-9) * 0.8, path)
    return path


def render_hybrid(manifest, key, family, stage, records, events):
    own, settings = manifest["spells"][key][stage], manifest["hybrid"]
    return fuse_records(manifest["models"][settings["model"]], describe_prompt(manifest, family, own), manifest["seconds"][stage],
                        settings["seed"], settings["noise"], records, stage, TAKES / f"init.{key}.{stage}.wav")


def fuse_records(model, prompt, seconds, seed, noise, records, stage, init_path, grit=True):
    # the whole stage is the init, so the take keeps its timing, shots included; loops are tiled, one-shots padded
    source = records if stage in LOOPS else np.concatenate([records, np.zeros((max(0, count(seconds) - len(records)), 2))])
    take = generate_take(model, prompt, seconds, seed, write_init(source, seconds, init_path), noise)
    fused = decode(take)[:len(records) if stage not in LOOPS else None]
    fused = fused / max(np.abs(fused).max(), 1e-9)
    if stage not in LOOPS:
        dry = records / max(np.abs(records).max(), 1e-9)
        attack = fade(run_board(dry[:count(0.25)], HighpassFilter(1500)), 0, 0.15)
        fused = place([(0, fade(fused, 0.005, 0.3)), (0, attack * db(-6))])
    # a fused take comes back bass-heavy, and small speakers play nothing below about 150 Hz
    return process(fused, stage, low_shelf=-6, with_sub=False, grit=grit)


def render_arm(arm, manifest, config, key, stage, events, takes, picks):
    spell = config["spells"][key]
    own = manifest["spells"][key]
    if arm in takes:
        seed = picks.get(f"{key}.{stage}.{arm}", manifest["seeds"][0])
        return shape_take(decode(takes[arm][seed]), stage, own[stage], own.get("shots"), events)
    records = render_records(config, key, stage, events)
    if arm == "records":
        return records
    return process(records, stage) if arm == "dsp" else render_hybrid(manifest, key, spell["family"], stage, records, events)


def save_stage(mix, key, arm, stage):
    save_wave(mix, PROTO / "stages" / f"{key}.{arm}.{stage}.wav")
    return round(len(mix) / RATE, 2)


def render_spell(manifest, config, key, events, picks):
    spell, own = config["spells"][key], manifest["spells"][key]
    takes = {stage: list_takes(manifest, key, spell["family"], stage) for stage in STAGES if stage in own}
    seconds, alternates = {arm: {} for arm in ARMS}, {arm: {} for arm in manifest["models"]}
    for stage in takes:
        target, cut = spell["loudness"][stage], spell.get("cut", {}).get(stage)
        for arm in ARMS:
            mix = render_arm(arm, manifest, config, key, stage, events, takes[stage], picks)
            seconds[arm][stage] = save_stage(level_stage(mix, stage, target, cut), key, arm, stage)
        for arm in manifest["models"]:
            for seed, path in takes[stage][arm].items():
                mix = shape_take(decode(path), stage, own[stage], own.get("shots"), events)
                save_stage(level_stage(mix, stage, target, cut), key, f"{arm}-{seed}", stage)
                alternates[arm].setdefault(stage, []).append(seed)
        print(f"mixed {key} {stage}", flush=True)
    return seconds, alternates


def build_alternates(key, alternates, picks, seeds):
    rows = []
    for arm, stages in alternates.items():
        for stage, takes in stages.items():
            picked = picks.get(f"{key}.{stage}.{arm}", seeds[0])
            buttons = "".join(build_button(f"{seed}{' ★' if seed == picked else ''}", f'data-src="stages/{key}.{arm}-{seed}.{stage}.wav"{" data-loop" if stage in LOOPS else ""}') for seed in takes)
            rows.append(f'<div class="palette"><h4>{ARMS[arm]} · {STAGES[stage]}</h4><div>{buttons}</div></div>')
    return f'<details><summary>Інші дублі нейромережі (★ - той, що в сцені)</summary>{"".join(rows)}</details>'


def build_card(key, manifest, config, events, lead, seconds, alternates, picks):
    rows = [build_palette_row(key, arm, {"title": title}, seconds[arm], events, lead) for arm, title in ARMS.items()]
    return f'<section><h3>{config["spells"][key]["title"]}</h3><video muted playsinline preload="auto" src="video/{key}.mp4#t=0.5"></video>{"".join(rows)}{build_alternates(key, alternates, picks, manifest["seeds"])}</section>'


def build_page(cards):
    style = STYLE + "\nsummary{cursor:pointer;min-height:44px;display:flex;align-items:center}"
    return f"""<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Порівняння способів</title><style>{style}</style>
<h1>Чотири способи зробити той самий звук</h1>
<p>Однаковий таймінг і гучність. «Уся сцена» - підготовка, 2,5 с прицілювання, кидок і влучання разом з ефектом.</p>
<label>Гучність <input type="range" min="0" max="1" step="0.05" value="0.8"></label>
<div class="cards">{"".join(cards)}</div>
<p>Powered by Stability AI.</p>
<script>{SCRIPT}</script></html>"""


def main(step):
    manifest = load(HERE / "manifest.json")
    config = load(HERE.parent / "recorded/families.json")
    TAKES.mkdir(parents=True, exist_ok=True)
    if step == "generate":
        for key in manifest["spells"]:
            for stage in STAGES:
                if stage in manifest["spells"][key]:
                    list_takes(manifest, key, config["spells"][key]["family"], stage)
        return
    assert step == "mix", "generate or mix"
    timing, leads = load(PROTO / "timing.json"), load(PROTO / "video/leads.json")
    picks = load(PICKS) if PICKS.exists() else {}
    cards = []
    for key in manifest["spells"]:
        events = timing["spells"][key]
        seconds, alternates = render_spell(manifest, config, key, events, picks)
        cards.append(build_card(key, manifest, config, events, leads.get(key, 0), seconds, alternates, picks))
    (PROTO / "studio.html").write_text(build_page(cards))
    print(PROTO / "studio.html")


if __name__ == "__main__":
    main(*sys.argv[1:])
