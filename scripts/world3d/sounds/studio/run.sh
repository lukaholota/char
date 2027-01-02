#!/bin/sh
# caffeinate -is sh scripts/world3d/sounds/studio/run.sh <earshot python>   from the repo root; safe to stop and run again
S=scripts/world3d/sounds/studio
PY="$HOME/.cache/holota-audio/sa3-venv/bin/python"
export HF_HOME="$HOME/.cache/earshot/hf"
bun $S/assign.ts || exit 1
for seed in 11 12 13 14; do
  "$PY" -I $S/batch.py render $seed
  [ -x "$1" ] && HF_HUB_OFFLINE=1 "$1" -I $S/pick.py
  "$PY" -I $S/batch.py page
  echo "PASS $seed COMPLETE"
done
