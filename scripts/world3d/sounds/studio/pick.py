#!/usr/bin/env python3
"""<earshot-venv>/bin/python -I pick.py
CLAP picks one take per sound of the batch. It measures closeness to the words, not how good the sound is."""
import json
from pathlib import Path

from earshot.models import clap

HERE = Path(__file__).resolve().parent
BATCH = HERE.parents[3] / ".shots/sound-proto/batch"
UNWANTED = ["a cartoon sound effect", "a musical chime melody", "a synthetic video game beep", "a person speaking", "quiet hiss and background noise"]
# choirs and bells are wanted there, toys and horror are not
UNWANTED_TONAL = ["a childish toy jingle", "a video game level up sound", "an eerie creepy horror sound", "a dark ominous drone", "a person screaming", "a person speaking", "a synthetic video game beep", "quiet hiss and background noise"]


def main():
    model = clap.get()
    unwanted, unwanted_tonal = model.embed_text(UNWANTED), model.embed_text(UNWANTED_TONAL)
    cache_path = BATCH / "scores.json"
    scores = json.loads(cache_path.read_text()) if cache_path.exists() else {}
    scored_at = cache_path.stat().st_mtime if cache_path.exists() else 0
    picks = {}
    for job in json.loads((BATCH / "jobs.json").read_text()):
        takes = sorted((BATCH / "takes").glob(f"{job['id']}.*.wav"))
        fresh = [take for take in takes if take.name not in scores or take.stat().st_mtime > scored_at]
        if fresh:
            wanted = model.embed_text([job["wanted"]])[0]
            for take in fresh:
                sound = model.embed_file(str(take))
                scores[take.name] = float(sound @ wanted - ((unwanted_tonal if job.get("tonal") else unwanted) @ sound).max())
        if takes:
            picks[job["id"]] = int(max(takes, key=lambda take: scores[take.name]).suffixes[-2][1:])
    cache_path.write_text(json.dumps(scores))
    (BATCH / "picks.json").write_text(json.dumps(picks, indent=1))
    print(f"picked {len(picks)} sounds from {len(scores)} takes")


if __name__ == "__main__":
    main()
