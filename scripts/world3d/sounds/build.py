"""Синтезує звуки 3D-світу: `python3 -I scripts/world3d/sounds/build.py` (numpy, scipy, ffmpeg).
Короткі складає в один файл, фон — окремими колами; записує каталог для клієнта й маніфест із ліцензією."""
import hashlib
import json
import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np
from scipy.io import wavfile
from spell_sounds import SPELL_SOUNDS
from voices import RATE, count, level_out, trim
from world_sounds import LOOPS, WORLD_SOUNDS

ROOT = HERE.parents[2]
OUT = ROOT / "public/world3d/sounds"
CATALOG = ROOT / "src/components/games/world3d/sound/sound-catalog.ts"
GAP = 0.08
LAP = 0.1
QUIET = {"step": -27, "door": -22, "fire-embers": -28, "fire-gather": -25, "arcane-gather": -27, "frost-gather": -27, "spark-gather": -27, "ice-settle": -28, "blade-swing": -25, "heavy-thump": -16, "wound-thud": -24, "heal-breath": -24, "veil-fall": -26, "spell-pass": -24, "fire-burst": -13, "lightning-crack": -14, "thunder-hit": -15, "frost-blast": -16}


def find_loudness(name):
    return QUIET.get(name, QUIET.get(name.split("-")[0], -19))


def encode(name, sound, rate):
    with tempfile.TemporaryDirectory() as folder:
        wave = pathlib.Path(folder) / "sound.wav"
        wavfile.write(wave, RATE, (np.clip(sound, -1, 1) * 32767).astype(np.int16))
        packed = pathlib.Path(folder) / "sound.mp3"
        subprocess.run(["ffmpeg", "-v", "error", "-i", wave, "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", rate, packed], check=True)
        data = packed.read_bytes()
    file = f"{name}-{hashlib.sha256(data).hexdigest()[:8]}.mp3"
    (OUT / file).write_bytes(data)
    return file, data


def pack_clips():
    pieces, clips, at = [np.zeros(count(GAP))], {}, GAP
    for name, takes in {**SPELL_SOUNDS, **WORLD_SOUNDS}.items():
        for take in takes:
            sound = level_out(trim(take()), find_loudness(name))
            clips.setdefault(name, []).append([round(at, 3), round(len(sound) / RATE, 3)])
            pieces += [sound, np.zeros(count(GAP))]
            at += len(sound) / RATE + GAP
    return clips, np.concatenate(pieces)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.mp3"):
        old.unlink()
    made = {}
    clips, sprite = pack_clips()
    sprite_file, made["clips"] = encode("clips", sprite, "80k")
    loops = {}
    for name, build in LOOPS.items():
        sound = level_out(build(), -26)
        lap = count(LAP)
        file, made[name] = encode(name, np.concatenate([sound[-lap:], sound, sound[:lap]]), "56k")
        loops[name.removeprefix("loop-")] = {"file": file, "seconds": round(len(sound) / RATE, 4)}
    (OUT / "manifest.json").write_text(json.dumps({
        "author": "Holota", "license": "Власний синтез, сторонніх записів немає", "source": "scripts/world3d/sounds",
        "files": [{"file": path.name, "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()} for path in sorted(OUT.glob("*.mp3"))],
    }, ensure_ascii=False, indent=2) + "\n")
    lines = [f'  "{name}": {json.dumps(takes)},' for name, takes in clips.items()]
    CATALOG.write_text("\n".join([
        "/// Згенеровано scripts/world3d/sounds/build.py: початок і довжина кожного звуку у спільному файлі, с.",
        f'export const CLIPS_FILE = "{sprite_file}";', f"export const LOOP_LAP = {LAP};",
        "export const CLIPS = {", *lines, "} as const satisfies Readonly<Record<string, readonly (readonly [start: number, seconds: number])[]>>;",
        "export type ClipName = keyof typeof CLIPS;",
        "export const LOOPS = {", *[f'  {name}: {{ file: "{loop["file"]}", seconds: {loop["seconds"]} }},' for name, loop in loops.items()], "} as const;",
        "export type LoopName = keyof typeof LOOPS;", "",
    ]))
    print(round(len(sprite) / RATE, 1), "s", {path.name: path.stat().st_size // 1024 for path in OUT.glob("*.mp3")})


main()
