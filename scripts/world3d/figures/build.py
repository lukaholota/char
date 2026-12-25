"""Збирає спільне для всіх 3D-героїв: тіло, шкіру й рухи з розпакованих наборів MakeHuman. Голови, вбрання, волосся й речі — у heroes/.

python -I build.py <тека з наборами> <public/world3d/figures> [крок]
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from build_body import build_body  # noqa: E402
from build_motion import build_motion  # noqa: E402
from manifest import refresh_manifest  # noqa: E402
from paint_skin import paint_skin  # noqa: E402

STEPS = {"body": build_body, "skin": paint_skin, "motion": build_motion}

if __name__ == "__main__":
    packs, out = Path(sys.argv[1]), Path(sys.argv[2])
    for name in sys.argv[3:] or STEPS:
        for file in STEPS[name](packs, out):
            print(f"{file['bytes'] / 1024:8.1f} КіБ  {file['file']}")
    refresh_manifest(out)
