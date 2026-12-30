import { Data3DTexture, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { EffectCrystals, RIME_REACH, type Crystal } from "@/components/games/world3d/effects/effect-crystals";
import { EffectWashes } from "@/components/games/world3d/effects/effect-washes";
import type { EffectShow, EffectStage } from "@/components/games/world3d/effects/effect-stage";
import { growCrystals } from "@/components/games/world3d/effects/stage-crystals";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import type { CrystalsStep } from "@/rules/world3d/spells/effect-steps";
import { isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";

const STEP: CrystalsStep = { kind: "crystals", from: "impact", at: 0, lasts: 4200, opensMs: 480, amount: 60, size: 0.42 };
const CONES = [0, 37, 200].flatMap((yaw) => [0, -12].flatMap((pitch) => [15, 60].map((sizeFeet): SpellVolume => ({ shape: "cone", sizeFeet, origin: [0, 1200, 0], yaw, pitch }))));

function listRolls(seed: number) {
  let state = seed;
  return () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
}

function growAt(volume: SpellVolume, quality: "high" | "light", seed: number) {
  const grown: Crystal[] = [];
  const base = { quality, crew: { list: () => [] }, stage: { space: { listSurfaces: () => [{ y: 0 }] } } };
  const stage = { base, crystals: { grow: (crystal: Crystal) => grown.push(crystal) } } as unknown as EffectStage;
  const show = { volume, reach: { read: () => 99 }, roll: listRolls(seed), startAt: 0, schedule: { impact: 200 }, center: new Vector3(0, 1.2, 0) } as unknown as EffectShow;
  growCrystals(stage, show, STEP);
  return grown;
}

/// Лишає рядки, які побачить відеокарта з цим #define чи без нього.
function resolveShader(source: string, isShown = source.includes("#define SHOWN")) {
  const open: boolean[] = [];
  return source.split("\n").filter((line) => {
    if (line.startsWith("#ifdef")) return void open.push(isShown);
    if (line.startsWith("#else")) return void open.push(!open.pop());
    if (line.startsWith("#endif")) return void open.pop();
    return open.every(Boolean);
  }).join("\n");
}

describe("паморозь довкола крижаних кристалів", () => {
  it.each([true, false])("мережива, а не суцільна пляма; знімок сцени: %s", (hasColor) => {
    const crystals = new EffectCrystals({ now: { value: 0 } } as never, createSharedUniforms(), { hasColor, uniforms: {} } as never, new Data3DTexture());
    const { fragmentShader } = crystals.meshes[0].material;
    expect(resolveShader(fragmentShader).match(/if\(vGrid\.y>\.001\)/g)).toHaveLength(1);
  });

  it.each([true, false])("на стоячій грані голки від ребер, а не комірки; знімок сцени: %s", (hasColor) => {
    const washes = new EffectWashes(createSharedUniforms(), { now: { value: 0 } } as never, { hasColor, uniforms: {} } as never, new Data3DTexture(), false, 1);
    const seen = resolveShader(washes.meshes[0].material.fragmentShader, hasColor);
    const [cells, needles, cover] = ["float hoar=", "hoar=mix(hoar,needles", "cover=reached*fade*edge*clamp(hoar"].map((part) => seen.indexOf(part));
    expect(cells).toBeGreaterThan(0);
    expect(needles).toBeGreaterThan(cells);
    expect(cover).toBeGreaterThan(needles);
  });

  it("не виходить за клин конуса", () => {
    const outside: string[] = [];
    for (const quality of ["high", "light"] as const) for (const volume of CONES) for (let seed = 1; seed <= 12; seed += 1) for (const { at, width } of growAt(volume, quality, seed)) for (let turn = 0; turn < 24; turn += 1) {
      const [x, z] = [Math.cos(turn * Math.PI / 12), Math.sin(turn * Math.PI / 12)].map((share) => share * width * RIME_REACH * 0.92);
      if (!isPointInVolume(volume, [(at.x + x) * 1000, at.y * 1000, (at.z + z) * 1000])) outside.push(`${quality} ${volume.sizeFeet} ${volume.yaw} ${volume.pitch} ${seed}`);
    }
    expect(outside).toEqual([]);
  });

  it("великий конус лишається густим", () => {
    expect(growAt(CONES[1], "high", 7).length).toBeGreaterThan(110);
  });
});
