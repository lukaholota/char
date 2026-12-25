import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import type { Ruleset } from "@/rules/types";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import { HERO_ITEMS } from "@/rules/world3d/heroes/items";
import { OUTFITS } from "@/rules/world3d/heroes/wardrobe";
import { changeCharacterLook, findCharacterLook, type LookChange } from "@/server/db/character-appearance";
import { buildPersCreature } from "@/server/db/pers-creature";
import { PERS_SHEET_INCLUDE } from "@/server/db/pers-sheet-include";
import { addGoblin, createMill, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 90_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const dress = (change: Partial<HeroRecipe>): HeroRecipe => ({ ...DEFAULT_APPEARANCE, model: "bard", ...change });
/// Найбільша спокуса дати бонус: латник, велетень, кожна зброя в руці, щит за спиною, плащ і його відсутність.
const LOOKS: Record<string, HeroRecipe> = {
  ...Object.fromEntries(Object.entries(OUTFITS).map(([key, { name, parts }]) => [name, dress({ parts: { ...DEFAULT_APPEARANCE.parts, ...parts } })])),
  ...Object.fromEntries(HERO_ITEMS.filter((item) => item !== "shield" && item !== "lute").map((item) => [`у руці ${item}`, dress({ slots: { main: item, off: "shield" } })])),
  "велетень із мʼязами": dress({ body: { ...DEFAULT_APPEARANCE.body, heightCm: 230, build: { muscle: 1, weight: 1, age: 0, proportions: 1 } } }),
  "малий і старий": dress({ body: { ...DEFAULT_APPEARANCE.body, heightCm: 90, build: { muscle: 0, weight: 0, age: 1, proportions: 0 } } }),
  "без плаща": dress({ parts: { ...DEFAULT_APPEARANCE.parts, cloak: null } }),
};

async function armHero(mill: Mill, ruleset: Ruleset) {
  const { persId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
  const suffix = ruleset === "RULES_2014" ? "2014" : "2024";
  const [fighter, human, dagger] = await Promise.all([
    prisma.class.findFirstOrThrow({ where: { name: `FIGHTER_${suffix}` } }),
    prisma.race.findFirstOrThrow({ where: { name: `HUMAN_${suffix}` } }),
    prisma.weapon.findFirstOrThrow({ where: { name: "DAGGER", ruleset } }),
  ]);
  await prisma.pers.update({ where: { persId: persId! }, data: { ruleset, classId: fighter.classId, raceId: human.raceId, str: 14, dex: 12 } });
  const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: persId!, weaponId: dagger.weaponId } });
  return { persId: persId!, persWeaponId };
}

async function readNumbers(mill: Mill, persId: number) {
  const [player, gm, pers] = await Promise.all([look(mill, mill.player.id), look(mill, mill.gm.id), prisma.pers.findUniqueOrThrow({ where: { persId }, include: PERS_SHEET_INCLUDE })]);
  const drop = (actors: typeof player.actors) => actors.map(({ look: _look, model: _model, ...numbers }) => numbers);
  return { sheet: buildPersCreature(pers), hitPoints: [pers.currentHp, pers.maxHp, pers.tempHp], world: [drop(player.actors), drop(gm.actors)], turn: player.turn };
}

async function wear(persId: number, userId: number, recipe: HeroRecipe) {
  const change = async (next: LookChange) => expect(await changeCharacterLook(persId, userId, next)).toMatchObject({ ok: true });
  await change({ change: "draft", draftRevision: (await findCharacterLook(persId)).draftRevision, look: recipe });
  const { revision, draftRevision } = await findCharacterLook(persId);
  await change({ change: "apply", revision, draftRevision });
}

const addAsset = async (ownerUserId: number, purpose: AssetPurpose) =>
  (await prisma.worldAsset.create({ data: { ownerUserId, purpose, name: "Модель", author: "—", license: "own", rightsConfirmedAt: new Date() } })).id;

describe("T12: косметика не надає бонусів", () => {
  it.each<Ruleset>(["RULES_2014", "RULES_2024"])("жоден вигляд героя, плаща чи зброї не міняє чисел листа й світу (%s)", async (ruleset) => {
    const mill = await createMill();
    const { persId, persWeaponId } = await armHero(mill, ruleset);
    await send(mill, mill.player.id, { kind: "enter" });
    await addGoblin(mill, [-17_000, 0, 5400]);
    const own = await readNumbers(mill, persId);
    expect(own.sheet).toMatchObject({ ac: "11", speed: "30 фт." });
    expect(own.sheet.actions).toContain("5 фт.");
    expect(own.world[0].find(({ key }) => key === `hero:${mill.actor.memberId}`)?.ability).toMatchObject({ strength: 14 });

    for (const [name, recipe] of Object.entries(LOOKS)) {
      await wear(persId, mill.player.id, recipe);
      expect((await look(mill, mill.gm.id)).actors.find(({ key }) => key === `hero:${mill.actor.memberId}`)!.look, name).toEqual(recipe);
      expect(await readNumbers(mill, persId), name).toEqual(own);
    }

    const [body, gear] = [await addAsset(mill.player.id, "creature"), await addAsset(mill.player.id, "gear")];
    for (const [index, item] of HERO_ITEMS.entries()) {
      expect(await changeCharacterLook(persId, mill.player.id, { change: "weapon", persWeaponId, revision: index + 1, look: { version: 1, item, metal: "#ffffff", grip: "#000000" }, assetId: gear })).toMatchObject({ ok: true });
      expect(await readNumbers(mill, persId), `кинджал виглядає як ${item}`).toEqual(own);
    }
    expect(await changeCharacterLook(persId, mill.player.id, { change: "model", revision: (await findCharacterLook(persId)).revision, assetId: body })).toMatchObject({ ok: true });
    expect(await readNumbers(mill, persId), "власна модель тіла").toEqual(own);

    const plate = await prisma.armor.findFirstOrThrow({ where: { name: "PLATE", ruleset } });
    await prisma.persArmor.create({ data: { persId, armorId: plate.armorId, equipped: true } });
    await prisma.pers.update({ where: { persId }, data: { str: 18 } });
    const trained = await readNumbers(mill, persId);
    expect(trained.sheet.ac).toBe("18");
    expect(trained.world).not.toEqual(own.world);
  });
});
