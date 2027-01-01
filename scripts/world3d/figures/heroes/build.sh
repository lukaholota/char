#!/bin/bash
# build.sh <крок> [назва…] — збирає героїв у public/world3d/figures. Кроки й змінні — у README.md.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/../../../.." && pwd); out="$repo/public/world3d/figures"
: "${HERO_LAB:?робоча тека поза репозиторієм}"
export HERO_LAB; HERO_LAB=$(cd "$HERO_LAB" && pwd); mkdir -p "$HERO_LAB/cut"
export HERO_BLENDER=${HERO_BLENDER:-blender}
py() { local script=$1; shift; "${HERO_PYTHON:-python3}" "$here/$script" "$@"; }
simplify() { (cd "$repo" && bun scripts/world3d/figures/heroes/export_lods.ts "$HERO_LAB" "$@"); }
cut_far_head() { py far_head.py cut "$out"; simplify head-far; py far_head.py pack "$out"; }
make_part() { local module=$1 part; shift; py wear.py bake "$module" "$@"; for part in "$@"; do simplify "wear-$part"; done; bind_wear "$@"; }

mend_wear() {
  case $1 in
    knight-cuirass|paladin-cuirass)
      py mend_plate.py "$out/wear" "$1"; py mend_rims.py "$out/wear" "$1"; py mend_armhole.py "$out/wear" "$1"
      if [ "$1" = paladin-cuirass ]; then py mend_crest.py "$out/wear"; fi
      py mend_belt.py "$out/wear" "$1" ;;
    knight-pauldrons) py mend_rims.py "$out/wear" "$1" ;;
    bard-bracers) py mend_ruffle.py "$out/wear" ;;
    knight-sabatons) py tint_sabatons.py "$out/wear" ;;
    ranger-jerkin) py mend_jerkin.py "$out/wear" ;;
    bard-doublet) py mend_doublet.py "$out/wear" ;;
    dragon-head|kobold-head) py mend_dragon.py "$out" "$1" ;;
    wizard-robe) py mend_robe.py "$out/wear" ;;
    bard-trousers|knight-greaves) py mend_trousers.py "$out/wear" "$1" ;;
  esac
}

# Кожна річ — окремий процес, щоб памʼять поверталася системі; річ із незмінним входом пропускаємо.
bind_wear() {
  local part into monk=
  for part in "$@"; do
    into="$out/wear"; case $part in monk-gi|monk-wraps) into="$HERO_LAB/monk"; monk=1; mkdir -p "$into" ;; esac
    if [ -f "$into/$part-3.bin" ] && [ -z "$(find "$HERO_LAB/body.json" "$HERO_LAB/cut" \( -name body.json -o -name "wear-$part.*" -o -name "wear-$part-*" \) -newer "$into/$part-3.bin")" ]; then echo "$part без змін"; else py wear.py bind "$into" "$part"; mend_wear "$part"; fi
  done
  [ -z "$monk" ] || py settle_monk.py "$HERO_LAB/monk" "$out"
}

step=${1:?крок}; shift
case $step in
  cloth) mkdir -p "$HERO_LAB/polyhaven"; [ -f "$HERO_LAB/polyhaven/sources.json" ] || py fetch_cloth.py "$HERO_LAB/polyhaven"; py paint_cloth.py "$out" ;;
  head)
    py make_head.py "${HERO_FACES:?тека FaceXModel із ICT-FaceKit}"
    for side in 1024 2048; do py raster.py $side; done
    py form.py; py uvpack.py; py strands.py
    [ ! -d "$HERO_LAB/skin-source" ] || py take_skin.py 1024; py paint_head.py 1024
    simplify head; py bind_parts.py "$out" head; py bind_parts.py "$out" maps; py head_morphs.py "$out/head"; cut_far_head ;;
  adopt) py adopt_head.py "$out" "${1:?опис голови}"; cut_far_head; "${HERO_PYTHON:-python3}" "$here/../manifest.py" "$out" ;;
  far-head) [ $# -eq 0 ] || out=$(cd "$1" && pwd)/public/world3d/figures; cut_far_head ;;
  faces) py design_faces.py "$here/faces.json" ;;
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
