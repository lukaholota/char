#!/usr/bin/env python3
"""<earshot-venv>/bin/python -I judge.py
CLAP picks one neural take per stage into picks.json and scores every mixed approach if `studio.py mix` has run.
A score says how close a file is to the words, not how good it sounds."""
import json
from pathlib import Path

from earshot.models import clap

HERE = Path(__file__).resolve().parent
PROTO = HERE.parents[3] / ".shots/sound-proto"
TAKES = Path.home() / ".cache/holota-audio/takes"
UNWANTED = ["a cartoon sound effect", "a musical chime melody", "a synthetic video game beep", "a person speaking", "quiet hiss and background noise"]


def score(model, path, wanted, unwanted):
    sound = model.embed_file(str(path))
    return float(sound @ wanted - (unwanted @ sound).max())


def index_takes():
    recipes = {path.with_suffix(".wav"): json.loads(path.read_text()) for path in TAKES.glob("*.json")}
    return {(dit, prompt, seed): wave for wave, (dit, prompt, _, seed, _, init) in recipes.items() if not init}


def main():
    manifest = json.loads((HERE / "manifest.json").read_text())
    model, takes = clap.get(), index_takes()
    unwanted = model.embed_text(UNWANTED)
    picks, table = {}, {}
    for key, spell in manifest["spells"].items():
        for stage in manifest["seconds"]:
            own = spell[stage]
            wanted = model.embed_text([own["prompt"]])[0]
            for arm, settings in manifest["models"].items():
                found = {seed: wave for (dit, prompt, seed), wave in takes.items() if dit == settings["dit"] and prompt.endswith(own["prompt"]) and seed in manifest["seeds"]}
                if found:
                    picks[f"{key}.{stage}.{arm}"] = max(found, key=lambda seed: score(model, found[seed], wanted, unwanted))
            for mixed in sorted((PROTO / "stages").glob(f"{key}.*.{stage}.wav")):
                arm = mixed.name.split(".")[1]
                if arm in {"records", "dsp", "hybrid", *manifest["models"]}:
                    table.setdefault(arm, []).append(score(model, mixed, wanted, unwanted))
    (HERE / "picks.json").write_text(json.dumps(picks, indent=1))
    for arm, scores in sorted(table.items()):
        print(f"{arm:11} mean {sum(scores) / len(scores):+.3f} over {len(scores)} stages")


if __name__ == "__main__":
    main()
