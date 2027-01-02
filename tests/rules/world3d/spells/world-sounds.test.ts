import { findSpellPresentation, PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";
import { existsSync, readdirSync } from "node:fs";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { listCueSounds } from "@/components/games/world3d/effects/cue-sounds";
import { findSoundUrl } from "@/rules/world3d/spells/spell-sounds";
import type { EffectCue, EffectOutcome } from "@/components/games/world3d/effects/effect-cue";
import { findStepSound } from "@/components/games/world3d/sound/find-step-sound";
import { CLIPS, CLIPS_FILE, LOOPS } from "@/components/games/world3d/sound/sound-catalog";
import { findPaintCode, type TerrainPaint, type WorldNode } from "@/rules/world3d/nodes";

const FOLDER = "public/world3d/sounds";
const target = (x: number, outcome: EffectOutcome) => ({ key: `creature:${x}`, feet: new Vector3(x, 0, 6), height: 1.8, outcome });
const buildCue = (spell: string | null, outcomes: EffectOutcome[], overrides: Partial<EffectCue> = {}): EffectCue => ({
  ruleset: "RULES_2014", spell, damageType: "SLASHING", from: new Vector3(0, 1.3, 4), to: new Vector3(0, 1.1, 6), volume: null, targets: outcomes.map((outcome, index) => target(index, outcome)), seed: 7, ...overrides,
});
const listNames = (cue: EffectCue) => listCueSounds(cue).map(({ name }) => name);

describe("Звукові файли", () => {
  it("кожен файл із каталогу лежить у public, зайвих немає", () => {
    const wanted = [CLIPS_FILE, ...Object.values(LOOPS).map(({ file }) => file)];
    expect(wanted.filter((file) => !existsSync(`${FOLDER}/${file}`))).toEqual([]);
    expect(readdirSync(FOLDER).filter((file) => file.endsWith(".mp3")).sort()).toEqual([...wanted].sort());
  });
});

describe("Звуки показу", () => {
  it("промах зброєю звучить блоком, а не влучанням", () => {
    expect(listNames(buildCue(null, ["hit"]))).toEqual(["blade-swing", "blade-hit"]);
    expect(listNames(buildCue(null, ["miss"]))).toEqual(["blade-swing", "shield-block"]);
  });

  it("постріл упритул звучить тятивою й устигає долетіти, а промах — без удару", () => {
    const shoot = (outcome: EffectOutcome, meters: number) => listCueSounds(buildCue(null, [outcome], { damageType: "PIERCING", isShot: true, from: new Vector3(0, 1.3, 6 - meters) }));
    expect(shoot("hit", 1).map(({ name }) => name)).toEqual(["arrow-loose", "pierce-hit"]);
    expect(shoot("miss", 1).map(({ name }) => name)).toEqual(["arrow-loose"]);
    expect([0, 0.4, 1].map((meters) => shoot("hit", meters)[1].delay)).toEqual([0.09, 0.09, 0.09]);
  });

  it("різні результати одного закляття звучать кожен на своїй цілі", () => {
    const sounds = listCueSounds(buildCue("eldritch-blast", ["hit", "miss", "hit"]));
    expect(sounds.filter(({ name }) => name === "spell.eldritch-blast.impact").map(({ at }) => at?.x)).toEqual([0, 2]);
    expect(sounds.filter(({ name }) => name === "spell-pass").map(({ at }) => at?.x)).toEqual([1]);
    expect(sounds.filter(({ name }) => name === "spell.eldritch-blast.cast")).toHaveLength(1);
  });

  it("стріли влучають одна за одною, а вибух області звучить раз на всіх", () => {
    const notes = listCueSounds(buildCue("magic-missile", ["hit", "hit", "hit"])).filter(({ name }) => name === "spell.magic-missile.impact").map(({ delay = 0 }) => delay);
    expect(notes).toEqual([...new Set(notes)].sort((left, right) => left - right));
    expect(notes).toHaveLength(3);
    const countHits = (spell: string, dice?: number) => listNames(buildCue(spell, ["hit"], { dice })).filter((name) => name === "spell.magic-missile.impact" || name === "spell.eldritch-blast.impact").length;
    expect([countHits("magic-missile", 3), countHits("magic-missile", 5), countHits("magic-missile"), countHits("eldritch-blast", 2)]).toEqual([3, 5, 1, 1]);
    const volume: EffectCue["volume"] = { shape: "sphere", origin: [0, 0, 9000], sizeFeet: 20 };
    expect(listNames(buildCue("fireball", ["hit", "saved", "saved"], { volume })).filter((name) => name === "spell.fireball.impact")).toHaveLength(1);
  });

  it("усі назви є в каталозі", () => {
    const cues = [null, "fire-bolt"].flatMap((spell) => ["SLASHING", "PIERCING", "BLUDGEONING", "FIRE", "COLD", "LIGHTNING", "THUNDER", "ACID", "POISON", "NECROTIC", "RADIANT", "FORCE", "PSYCHIC", null].flatMap((damageType) => (["hit", "miss", "healed"] as const).map((outcome) => buildCue(spell, [outcome], { damageType }))));
    expect(cues.flatMap(listNames).filter((name) => !(name in CLIPS) && !findSoundUrl(name))).toEqual([]);
    const named = PRESENTED_SPELLS.flatMap((spell) => (["RULES_2014", "RULES_2024"] as const).flatMap((ruleset) => findSpellPresentation(ruleset, spell)!.sounds.map(({ name }) => name)));
    expect(named.filter((name) => !(name in CLIPS))).toEqual([]);
  });
});

describe("Крок за матеріалом", () => {
  const at = { x: 1500, y: 0, z: 500 };
  const terrain = (paints: TerrainPaint[]): WorldNode => ({ kind: "terrain", id: "ground", at: [0, 0, 0], yaw: 0, cell: 1000, columns: 2, rows: 1, heights: [0, 0, 0, 0, 0, 0], paint: paints.map(findPaintCode).join("") });
  const node = (fields: Partial<WorldNode> & { kind: WorldNode["kind"] }) => ({ id: "node", at: [0, 0, 0], yaw: 0, ...fields }) as WorldNode;

  it.each([
    [terrain(["grass", "gravel"]), "step-gravel"],
    [terrain(["cobble", "mud"]), "step-puddle"],
    [node({ kind: "slab", material: "planks" }), "step-wood"],
    [node({ kind: "bridge", style: "stone" }), "step-stone"],
    [node({ kind: "bridge", style: "rope" }), "step-wood"],
    [node({ kind: "prop" }), "step-wood"],
    [node({ kind: "asset" }), "step-stone"],
    [null, "step-stone"],
  ] as const)("підлога %#", (ground, sound) => {
    expect(findStepSound(ground, at, null)).toBe(sound);
  });

  it("поза краєм терену береться найближча клітинка, а у воді — калюжа", () => {
    const ground = terrain(["grass", "gravel"]);
    expect(findStepSound(ground, { ...at, x: -900 }, null)).toBe("step-grass");
    expect(findStepSound(ground, at, 200)).toBe("step-puddle");
    expect(findStepSound(ground, at, 20)).toBe("step-gravel");
  });
});
