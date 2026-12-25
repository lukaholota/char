"""Перелік файлів героїв: звірка ваги й сум; авторів і дозволи правлять руками.

python manifest.py <public/world3d/figures>
"""
import hashlib
import json
import sys
from pathlib import Path


def refresh_manifest(out: Path) -> dict:
    path = out / "manifest.json"
    manifest = json.loads(path.read_text())
    files = sorted(file for file in out.rglob("*") if file.is_file() and file.suffix in (".bin", ".webp"))
    manifest["files"] = [{"file": str(file.relative_to(out)), "bytes": file.stat().st_size, "sha256": hashlib.sha256(file.read_bytes()).hexdigest()} for file in files]
    path.write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + "\n")
    return manifest


if __name__ == "__main__":
    files = refresh_manifest(Path(sys.argv[1]))["files"]
    print(len(files), "файлів,", round(sum(file["bytes"] for file in files) / 2**20, 1), "МіБ")
