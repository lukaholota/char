import { MathUtils } from "three";
import { findButtShare, findExtremes, type HeroBuild } from "@/rules/world3d/hero-build";
import type { HeroCore } from "./hero-library";

/// slope — найкрутіший вихід спини назад, метр на метр висоти (близько 37°).
const BACK = { axisZ: 0.02, row: 0.04, wide: 0.3, slope: 0.75, deep: 0.08, solid: 0.15, edge: 0.36 } as const;
const ARM = /upperarm|lowerarm|hand|thumb|index|middle|ring|pinky/;

/// Сума морфів лишає западину над сідницями, і одяг на ній стає полицею: заповнюємо її на вже готовому тілі.
export function fillBack(spots: Float32Array, core: HeroCore, build: HeroBuild, top: number) {
  const share = Math.min(1, 2 * findButtShare(build));
  if (!share) return;
  const torso = measureTorsoShares(core);
  const depths = measureDepths(spots, torso, top);
  const lacks = findLacks(depths, share, findExtremes(build).obese);
  for (let spot = 0; spot < core.body; spot += 1) {
    const at = spot * 3;
    const row = Math.max(0, Math.min(lacks.length - 1, spots[at + 1] / BACK.row));
    const low = Math.floor(row);
    const lack = MathUtils.lerp(lacks[low], lacks[Math.min(lacks.length - 1, low + 1)], row - low);
    if (!lack) continue;
    const behind = MathUtils.smoothstep(BACK.axisZ - spots[at + 2], 0, BACK.deep);
    spots[at + 2] -= lack * behind * (1 - MathUtils.smoothstep(Math.abs(spots[at]), BACK.solid, BACK.edge)) * torso[spot];
  }
}

function measureTorsoShares(core: HeroCore): Float32Array {
  const isArm = core.bones.map(({ name }) => ARM.test(name));
  return Float32Array.from({ length: core.body }, (_, spot) => {
    let arm = 0;
    for (let at = spot * 4; at < spot * 4 + 4; at += 1) if (isArm[core.boneIds[at]]) arm += core.boneShares[at] / 255;
    return Math.max(0, 1 - arm);
  });
}

/// Найдальша точка спини в кожному ряді, від землі до шиї.
function measureDepths(spots: Float32Array, torso: Float32Array, top: number): number[] {
  const depths: number[] = new Array(Math.ceil(top / BACK.row)).fill(0);
  for (let spot = 0; spot < torso.length; spot += 1) {
    const row = Math.floor(spots[spot * 3 + 1] / BACK.row);
    if (row < depths.length && torso[spot] > 0.5 && Math.abs(spots[spot * 3]) < BACK.wide) depths[row] = Math.max(depths[row], BACK.axisZ - spots[spot * 3 + 2]);
  }
  return depths;
}

/// Вище найширшого місця спина не западає крутіше за slope, а в огрядного йде натягнутою ниткою до шиї.
function findLacks(depths: readonly number[], share: number, obese: number): number[] {
  const height = depths.length * BACK.row;
  let widest = Math.floor(depths.length * 0.35);
  for (let row = widest; row * BACK.row < height * 0.7; row += 1) if (depths[row] > depths[widest]) widest = row;
  const taut = stretchOver(depths.slice(widest));
  let slid = depths[widest];
  return depths.map((depth, row) => {
    if (row <= widest) return 0;
    slid = Math.max(depth, slid - BACK.row * BACK.slope);
    return Math.max((slid - depth) * share, (taut[row - widest] - depth) * obese);
  });
}

function stretchOver(values: readonly number[]): number[] {
  const corners: number[] = [];
  for (let at = 0; at < values.length; at += 1) {
    while (corners.length > 1) {
      const [first, last] = [corners[corners.length - 2], corners[corners.length - 1]];
      if ((values[last] - values[first]) * (at - first) > (values[at] - values[first]) * (last - first)) break;
      corners.pop();
    }
    corners.push(at);
  }
  return values.map((_, at) => {
    const next = corners.findIndex((corner) => corner >= at);
    const [from, to] = [corners[Math.max(0, next - 1)], corners[next]];
    return from === to ? values[to] : MathUtils.lerp(values[from], values[to], (at - from) / (to - from));
  });
}
