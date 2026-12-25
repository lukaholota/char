#!/bin/bash
# build.sh <крок> [назва…] — збирає героїв у public/world3d/figures. Кроки й змінні — у README.md.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/../../../.." && pwd); out="$repo/public/world3d/figures"
: "${HERO_LAB:?робоча тека поза репозиторієм}"
export HERO_LAB; HERO_LAB=$(cd "$HERO_LAB" && pwd); mkdir -p "$HERO_LAB/cut"
export HERO_BLENDER=${HERO_BLENDER:-blender}
py() { local script=$1; shift; "${HERO_PYTHON:-python3}" "$here/$script" "$@"; }
simplify() { (cd "$repo" && bun scripts/world3d/figures/heroes/export_lods.ts "$HERO_LAB" "$@"); }
make_part() { local module=$1 part; shift; py wear.py bake "$module" "$@"; for part in "$@"; do simplify "wear-$part"; done; bind_wear "$@"; }

# Кожна річ — окремий процес, щоб памʼять поверталася системі; річ із незмінним входом пропускаємо.
bind_wear() {
  local part
  for part in "$@"; do
    if [ -f "$out/wear/$part-3.bin" ] && [ -z "$(find "$HERO_LAB/body.json" "$HERO_LAB/cut" \( -name body.json -o -name "wear-$part.*" -o -name "wear-$part-*" \) -newer "$out/wear/$part-3.bin")" ]; then echo "$part без змін"; else py wear.py bind "$out/wear" "$part"; fi
  done
}

step=${1:?крок}; shift
case $step in
  cloth) mkdir -p "$HERO_LAB/polyhaven"; [ -f "$HERO_LAB/polyhaven/sources.json" ] || py fetch_cloth.py "$HERO_LAB/polyhaven"; py paint_cloth.py "$out" ;;
  head)
    "$HERO_BLENDER" -b --disable-autoexec "${HERO_HEADS:?файл human_base_meshes_bundle.blend}" --python "$here/export_head.py" -- "$HERO_LAB"
    for side in 1024 2048; do py raster.py $side; done
    py form.py; py uvpack.py; py strands.py; py paint_head.py 2048
    simplify head; py bind_parts.py "$out" head; py bind_parts.py "$out" maps; py head_morphs.py "$out/head" ;;
  hair) py hair.py "$out/strands" "$@" ;;
  body) (cd "$repo" && bun scripts/world3d/figures/heroes/dump-body.ts "$out" "$HERO_LAB"); py bind_parts.py "$out" author ;;
  bard)
    for script in cut_soft cut_shells cut_gear cut_props bake_suit split_bard; do py $script.py; done
    parts=(bard-doublet bard-trousers bard-boots bard-bracers bard-cloak)
    for part in "${parts[@]}"; do simplify "wear-$part"; done; bind_wear "${parts[@]}"
    simplify lute rapier scabbard; py bind_parts.py "$out" props lute rapier scabbard ;;
  part) make_part "$@" ;;
  levels) for part in "$@"; do simplify "wear-$part"; done; bind_wear "$@" ;;
  props) py cut_weapons.py "$@"; [ $# -gt 0 ] || set -- $(py cut_weapons.py --list); simplify "$@"; py bind_parts.py "$out" props "$@" ;;
  manifest) "${HERO_PYTHON:-python3}" "$here/../manifest.py" "$out" ;;
  *) echo "невідомий крок $step"; exit 64 ;;
esac
