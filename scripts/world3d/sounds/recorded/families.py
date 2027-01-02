#!/usr/bin/env python3
"""python3 -I families.py  (after timing.ts)
One file per stage for each spell family palette, plus .shots/sound-proto/families.html to hear them with the effect."""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from render import PROTO, RATE, count, decode, fade, match_loudness, render_layers, finish  # noqa: E402

STAGES = {"prepare": "Підготовка", "aim": "Прицілювання (петля)", "cast": "Кидок", "impact": "Влучання", "sustain": "Горить (петля)"}
LOOPS = ("aim", "sustain")
LOOP_CROSS_SECONDS = 0.6


def shrink(layers, spell):
    return [{**layer, "len": layer["len"] * spell["size"], "at": layer.get("at", 0) * spell["size"], "pitch": layer.get("pitch", 0) + spell["lift"]} for layer in layers]


def inherit_palette(palettes, name):
    palette = palettes[name]
    if "like" not in palette:
        return palette
    base = palettes[palette["like"]]
    return base | palette | {"spells": {key: base["spells"][key] | own for key, own in palette["spells"].items()}}


def list_stages(palette, key, spell):
    own = palette["spells"][key]
    # the shared charge keeps its beats for a small spell too
    charge = {**spell, "size": 1} if palette.get("keepsTiming") else spell
    shared = {"prepare": shrink(palette["prepare"], charge), "aim": [{**layer, "pitch": layer.get("pitch", 0) + spell["lift"]} for layer in palette["aim"]]}
    return {stage: (shared | own)[stage] for stage in STAGES if stage in shared | own}


def time_from_impact(events):
    return {**events, "impact": 0, "impacts": [at - events["impact"] for at in events["impacts"]]}


def make_loop(mix, length):
    cross = count(LOOP_CROSS_SECONDS)
    body = mix[:length].copy()
    ramp = np.linspace(0, 1, cross)[:, None]
    body[:cross] = body[:cross] * np.sqrt(ramp) + mix[length:length + cross] * np.sqrt(1 - ramp)
    return body


def cut_tail(mix, seconds):
    return fade(mix[:count(seconds)], 0, seconds * 0.35) if seconds and len(mix) > count(seconds) else mix


def render_stage(stage, layers, spell, events):
    recipe = {"layers": layers, "space": spell["space"]}
    mix = render_layers(recipe, time_from_impact(events) if stage == "impact" else events, True)
    target = spell["loudness"][stage]
    assert len(mix) > count(0.3) and np.abs(mix).max() > 0.01, f"{stage}: the layers render to silence or almost nothing"
    if stage in LOOPS:
        return match_loudness(make_loop(mix, count(min(layer["len"] for layer in layers) - LOOP_CROSS_SECONDS)), target)
    return finish(cut_tail(mix, spell.get("cut", {}).get(stage)), target)


def save_wave(mix, path):
    wavfile.write(path, RATE, (np.clip(mix, -1, 1) * 32767).astype(np.int16))


def render_spell(key, spell, family, events):
    rows = {}
    for name in family["palettes"]:
        palette = inherit_palette(family["palettes"], name)
        if family["palettes"][name].get("archived") or key not in palette["spells"]:
            continue
        rows[name] = {}
        for stage, layers in list_stages(palette, key, spell).items():
            mix = render_stage(stage, layers, spell, events)
            save_wave(mix, PROTO / "stages" / f"{key}.{name}.{stage}.wav")
            rows[name][stage] = round(len(mix) / RATE, 2)
            print(f"{key:15} {name:8} {stage:8} {len(mix) / RATE:5.2f} s  peak {np.abs(mix).max():.2f}")
    return rows


def build_button(label, attributes):
    return f'<button type="button" aria-pressed="false" {attributes}>{label}</button>'


def build_palette_row(key, name, palette, seconds, events, lead):
    files = {stage: f"stages/{key}.{name}.{stage}.wav" for stage in seconds}
    scene = json.dumps({"files": files, "seconds": seconds, "lead": lead, "impact": events["impact"] / 1000})
    buttons = [build_button("▶ Уся сцена", f"class=\"scene\" data-scene='{scene}'")]
    buttons += [build_button(STAGES[stage], f'data-src="{src}"{" data-loop" if stage in LOOPS else ""}') for stage, src in files.items()]
    return f'<div class="palette"><h4>{palette["title"]}</h4><div>{"".join(buttons)}</div></div>'


def build_card(key, spell, family, seconds, events, lead):
    rows = [build_palette_row(key, name, palette, seconds[name], events, lead) for name, palette in family["palettes"].items() if name in seconds]
    if "previous" in spell:
        attributes = f'data-src="mixes/{key}.{spell["previous"]}.mp3" data-lead="{lead}"'
        rows.append(f'<div class="palette"><h4>З минулого разу</h4><div>{build_button("▶ Як було (один файл)", attributes)}</div></div>')
    return f'<section><h3>{spell["title"]}</h3><video muted playsinline preload="auto" src="video/{key}.mp4#t=0.5"></video>{"".join(rows)}</section>'


STYLE = """
body{margin:0 auto;max-width:1180px;padding:24px;background:#17130f;color:#f1e4c8;font:16px/1.45 Georgia,serif}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(460px,1fr));gap:28px}
h2{margin:32px 0 4px}h3{margin:0 0 8px}h4{margin:14px 0 6px;font-size:16px}
ul{margin:0 0 16px;padding-left:20px}
video{width:100%;aspect-ratio:3/2;border-radius:8px;background:#000}
.palette>div{display:flex;flex-wrap:wrap;gap:8px}
button{font:inherit;min-height:44px;padding:8px 12px;border-radius:8px;border:1px solid #6b5a3c;background:#241d15;color:inherit;cursor:pointer}
button.scene{background:#3a2d18;border-color:#c89b3c}
button[aria-pressed=true]{background:#c89b3c;color:#17130f;border-color:#c89b3c}
label{display:flex;gap:12px;align-items:center}
@media (max-width:560px){.cards{grid-template-columns:1fr}}"""

SCRIPT = """
const AIM_SECONDS = 2.5, SUSTAIN_SECONDS = 6;
const volume = document.querySelector("input");
let stopCurrent = () => {};
function play(button) {
  const wasPlaying = button.getAttribute("aria-pressed") === "true";
  stopCurrent();
  if (wasPlaying) return;
  const video = button.closest("section").querySelector("video"), timers = [], sounds = [];
  const later = (seconds, act) => timers.push(setTimeout(act, seconds * 1000));
  const ramp = (audio, to, seconds) => { const from = audio.volume, started = performance.now(); const tick = setInterval(() => { const done = Math.min(1, (performance.now() - started) / (seconds * 1000)); audio.volume = from + (to - from) * done; if (done === 1) clearInterval(tick); }, 20); timers.push(tick); };
  const start = (src, loop, fadeIn) => { const audio = new Audio(src); audio.loop = loop; audio.volume = fadeIn ? 0 : Number(volume.value); audio.play(); sounds.push(audio); if (fadeIn) ramp(audio, Number(volume.value), fadeIn); return audio; };
  const end = () => { timers.forEach(clearTimeout); sounds.forEach((audio) => audio.pause()); video?.pause(); button.setAttribute("aria-pressed", "false"); stopCurrent = () => {}; };
  button.setAttribute("aria-pressed", "true");
  stopCurrent = end;
  const showEffect = () => { video.currentTime = 0; video.play(); };
  if (button.dataset.scene) {
    const { files, seconds, lead, impact } = JSON.parse(button.dataset.scene);
    video.currentTime = 0;
    start(files.prepare, false);
    const cast = seconds.prepare * 0.6 + AIM_SECONDS;
    let aim;
    later(seconds.prepare * 0.6, () => { aim = start(files.aim, true, 0.5); });
    later(cast, () => { ramp(aim, 0, 0.25); showEffect(); });
    later(cast + lead, () => start(files.cast, false));
    later(cast + lead + impact, () => start(files.impact, false));
    let finish = cast + lead + impact + seconds.impact;
    if (files.sustain) {
      let sustain;
      later(cast + lead + impact + 0.9, () => { sustain = start(files.sustain, true, 1); });
      finish = cast + lead + impact + SUSTAIN_SECONDS;
      later(finish - 1.5, () => ramp(sustain, 0, 1.4));
    }
    later(finish + 0.2, end);
  } else if (button.dataset.lead) {
    showEffect();
    later(Number(button.dataset.lead), () => { start(button.dataset.src, false).onended = end; });
  } else {
    const audio = start(button.dataset.src, button.hasAttribute("data-loop"));
    audio.onended = end;
    if (audio.loop) later(8, end);
  }
}
document.addEventListener("click", (event) => { const button = event.target.closest("button"); if (button) play(button); });"""


def build_generated_card():
    buttons = []
    for name, title, target in (("charge", "Заряд", -23), ("impact", "Плазмовий вибух", -17)):
        source = PROTO / "earshot" / f"{name}.wav"
        if source.exists():
            save_wave(finish(decode(source), target), PROTO / "stages" / f"earshot.{name}.wav")
            buttons.append(build_button(title, f'data-src="stages/earshot.{name}.wav"'))
    if not buttons:
        return ""
    return f'<h2>Проба генерації (earshot)</h2><p>Зібрано самим earshot за описом словами, без моїх шарів. Гучність вирівняна з нашими.</p><section class="palette"><div>{"".join(buttons)}</div></section>'


def build_page(config, seconds, timing, leads):
    parts = []
    for name, family in reversed(config["families"].items()):
        about = "".join(f'<li><b>{palette["title"]}</b> - {palette["about"]}</li>' for palette in family["palettes"].values() if not palette.get("archived"))
        cards = [build_card(key, spell, family, seconds[key], timing["spells"][key], leads.get(key, 0)) for key, spell in config["spells"].items() if spell["family"] == name]
        parts.append(f'<h2>{family["title"]}</h2><ul>{about}</ul><div class="cards">{"".join(cards)}</div>')
    return f"""<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Дві родини звуків</title><style>{STYLE}</style>
<h1>Силова магія і вогонь</h1>
<p>«Уся сцена» - підготовка, 2,5 с прицілювання, кидок і влучання разом з ефектом. Окремі кнопки - кожна стадія сама. Повторне натискання зупиняє.</p>
<label>Гучність <input type="range" min="0" max="1" step="0.05" value="0.8"></label>
{"".join(parts)}
{build_generated_card()}
<script>{SCRIPT}</script></html>"""


def main():
    config = json.loads((HERE / "families.json").read_text())
    timing = json.loads((PROTO / "timing.json").read_text())
    leads = json.loads((PROTO / "video/leads.json").read_text())
    (PROTO / "stages").mkdir(exist_ok=True)
    seconds = {key: render_spell(key, spell, config["families"][spell["family"]], timing["spells"][key]) for key, spell in config["spells"].items()}
    (PROTO / "families.html").write_text(build_page(config, seconds, timing, leads))
    print(PROTO / "families.html")


if __name__ == "__main__":
    main()
