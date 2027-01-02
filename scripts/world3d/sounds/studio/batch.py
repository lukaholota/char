#!/usr/bin/env python3
"""batch.py render <seed> | batch.py page      (sa3-venv python -I; run.sh does everything)
Hybrid sounds for every family and every spell with its own sound, then .shots/sound-proto/batch.html."""
import json
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "recorded"))
from studio import TAKES, fuse_records, level_stage  # noqa: E402
from families import LOOPS, save_wave, shrink  # noqa: E402
from render import PROTO, decode, render_layers, save  # noqa: E402

BATCH = PROTO / "batch"
MODEL = {"dit": "medium", "decoder": "same-l"}
NOISE = 0.6
# choirs and bells keep their chords only with a lighter rewrite and no distortion
TONAL_NOISE = 0.52
EVENTS = {"flightAt": 0, "impact": 0, "impacts": [0]}
SECONDS = {"prepare": 3, "aim": 6, "sustain": 6, "cast": 3, "impact": 5}
LOUDNESS = {"prepare": -22, "aim": -31, "sustain": -27, "cast": -18, "impact": -15, "cast-small": -20, "impact-small": -19}
CUT = {"prepare": 2.0, "cast": 1.4, "impact": 2.8, "cast-small": 0.8, "impact-small": 1.4}
SIZES = {"big": ("A big and powerful one. ", {"size": 1, "lift": 0}), "small": ("A small, light and short one. ", {"size": 0.6, "lift": 3})}


def load(path):
    return json.loads(path.read_text())


def expand_layers(layers):
    return [{"from": "start", "source": source, "len": length, "gain": gain, **(extra[0] if extra else {})} for source, length, gain, *extra in layers]


def describe_prompt(family, own):
    return f"TrackType: SFX, {family['style']}, close and dry, cinematic film sound design. {own}"


def build_job(name, family, stage, wanted, layers, level):
    return {"id": name, "stage": stage, "wanted": wanted, "prompt": describe_prompt(family, wanted), "layers": layers, "space": family["space"],
            "loudness": LOUDNESS[level], "cut": CUT.get(level), "tonal": family.get("tonal", False)}


def size_sound(size, family):
    words, scale = SIZES[size]
    # a small spell pitched up turns a choir into a toy
    return words, {**scale, "lift": 0} if family.get("tonal") else scale


def list_family_jobs(key, family, lingers):
    stages = ["prepare", "aim", *(["sustain"] if lingers else [])]
    jobs = [build_job(f"family.{key}.{stage}", family, stage, family[stage][0], expand_layers(family[stage][1]), stage) for stage in stages]
    for stage in ("cast", "impact"):
        for size in SIZES:
            words, scale = size_sound(size, family)
            wanted, layers = family[stage]
            level = stage if size == "big" else f"{stage}-small"
            jobs.append(build_job(f"family.{key}.{stage}-{size}", family, stage, words + wanted, shrink(expand_layers(layers), scale), level))
    return jobs


def list_spell_jobs(key, own, family, size):
    _, scale = size_sound(size, family)
    jobs = []
    for stage in ("cast", "impact", "sustain"):
        if stage not in own:
            continue
        layers = expand_layers(family[stage][1])
        level = stage if size == "big" or stage == "sustain" else f"{stage}-small"
        jobs.append(build_job(f"spell.{key}.{stage}", family, stage, own[stage], layers if stage == "sustain" else shrink(layers, scale), level))
    return jobs


def list_jobs():
    catalog, spells = load(HERE / "catalog.json"), load(BATCH / "map.json")
    sizes = {spell["key"]: spell["size"] for spell in spells}
    lingering = {spell["family"] for spell in spells if spell["lingers"]}
    own_jobs = [job for key, own in catalog["signatures"].items() if not own.get("reuse")
                for job in list_spell_jobs(key, own, catalog["families"][own["family"]], sizes[key])]
    return own_jobs + [job for key, family in catalog["families"].items() for job in list_family_jobs(key, family, key in lingering)]


def render_job(job, seed, out):
    records = render_layers({"layers": job["layers"], "space": {"seconds": job["space"][0], "wet": job["space"][1]}}, EVENTS, False)
    noise = TONAL_NOISE if job["tonal"] else NOISE
    mix = fuse_records(MODEL, job["prompt"], SECONDS[job["stage"]], seed, noise, records, job["stage"], TAKES / f"init.batch.{job['id']}.wav", grit=not job["tonal"])
    save_wave(level_stage(mix, job["stage"], job["loudness"], job["cut"]), out)


def render(seed):
    jobs, failed, started = list_jobs(), [], time.time()
    (BATCH / "takes").mkdir(parents=True, exist_ok=True)
    TAKES.mkdir(parents=True, exist_ok=True)
    (BATCH / "jobs.json").write_text(json.dumps([{"id": job["id"], "wanted": job["wanted"], "tonal": job["tonal"]} for job in jobs]))
    for number, job in enumerate(jobs, 1):
        out = BATCH / "takes" / f"{job['id']}.{seed}.wav"
        if out.exists():
            continue
        try:
            render_job(job, seed, out)
            print(f"seed {seed} {number}/{len(jobs)} {job['id']} at {time.time() - started:.0f}s", flush=True)
        except Exception as error:
            failed.append(job["id"])
            print(f"FAILED {job['id']} seed {seed}: {error!r} {getattr(error, 'stderr', b'') or b''!r}"[:1500], flush=True)
    print(f"seed {seed} done, {len(failed)} failed: {failed}", flush=True)


def list_seeds(name):
    return sorted(int(path.suffixes[-2][1:]) for path in (BATCH / "takes").glob(f"{name}.*.wav"))


def publish(source, name):
    target = BATCH / "final" / f"{name}.mp3"
    if not target.exists() or target.with_suffix(".from").read_text() != str(source) or source.stat().st_mtime > target.stat().st_mtime:
        save(decode(source), target)
        target.with_suffix(".from").write_text(str(source))
    return f"batch/final/{name}.mp3?{int(target.stat().st_mtime)}"


def collect_sounds(catalog):
    picks = load(BATCH / "picks.json") if (BATCH / "picks.json").exists() else {}
    sounds, takes = {}, {}
    for job in list_jobs():
        seeds = list_seeds(job["id"])
        if not seeds:
            continue
        picked = picks.get(job["id"]) if picks.get(job["id"]) in seeds else seeds[0]
        sounds[job["id"]] = publish(BATCH / "takes" / f"{job['id']}.{picked}.wav", job["id"])
        takes[job["id"]] = {"picked": picked, "seeds": seeds}
    for key, own in catalog["signatures"].items():
        if own.get("reuse"):
            for path in (PROTO / "stages").glob(f"{key}.hybrid.*.wav"):
                stage = path.suffixes[-2][1:]
                sounds[f"spell.{key}.{stage}"] = publish(path, f"spell.{key}.{stage}")
    return sounds, takes


def build_page():
    catalog, spells = load(HERE / "catalog.json"), load(BATCH / "map.json")
    (BATCH / "final").mkdir(parents=True, exist_ok=True)
    sounds, takes = collect_sounds(catalog)
    data = {"sounds": sounds, "takes": takes, "spells": spells, "own": list(catalog["signatures"]),
            "families": {key: family["title"] for key, family in catalog["families"].items()}}
    page = (HERE / "page.html").read_text().replace("/*DATA*/null", json.dumps(data, ensure_ascii=False).replace("</", "<\\/"))
    (PROTO / "batch.html").write_text(page)
    silent = [name for name, src in sounds.items() if np.abs(decode(PROTO / src.split("?")[0])).max() < 0.01]
    print(f"page: {len(sounds)} sounds, {len(silent)} silent {silent[:10]}")


if __name__ == "__main__":
    command, *rest = sys.argv[1:]
    {"render": lambda: render(int(rest[0])), "page": build_page}[command]()
