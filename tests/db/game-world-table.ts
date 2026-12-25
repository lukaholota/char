import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { prisma } from "@/lib/prisma";
import type { LootItemRef } from "@/rules/world3d/loot";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { WorldCommand } from "@/rules/world3d/protocol";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { insertGameRollEvent } from "@/server/db/game-roll-events";
import { bindMemberPers } from "@/server/db/game-sessions";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { CHEST, createMill, createPers, createUser, edit, send, type Draftless, type Mill } from "./game-world-setup";

export const [HERE, BESIDE, FAR]: Vec3Mm[] = [[-15_000, 0, 5400], [-15_000, 0, 3800], [-17_000, 0, 15_000]];
type Placing = Extract<Draftless<WorldCommand>, { kind: "loot-place" }>;

/// Двоє гравців поруч, біля порожнього місця для скрині.
export async function createTable() {
  const mill = await createMill();
  const friend = await createUser("friend");
  await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: friend.id, role: "PLAYER" } });
  await bindMemberPers(mill.sessionId, friend.id, await createPers(friend.id, "Борін"));
  const members = await prisma.gameSessionMember.findMany({ where: { gameSessionId: mill.sessionId, persId: { not: null } }, select: { id: true, persId: true, userId: true } });
  const findHero = (userId: number) => {
    const member = members.find((row) => row.userId === userId)!;
    return { userId, persId: member.persId!, memberId: member.id, actor: { kind: "hero" as const, memberId: member.id } };
  };
  const [arwen, borin] = [findHero(mill.player.id), findHero(friend.id)];
  for (const [hero, goal] of [[arwen, HERE], [borin, BESIDE]] as const) expect(await send(mill, mill.gm.id, { kind: "place", actor: hero.actor, goal: [...goal] })).toMatchObject({ ok: true });
  return { mill, arwen, borin };
}
export type Hero = Awaited<ReturnType<typeof createTable>>["arwen"];

export async function placeLoot(mill: Mill, item: LootItemRef, terms: Partial<Placing> = {}) {
  expect(await send(mill, mill.gm.id, { kind: "loot-place", at: [...HERE], nodeId: null, item, look: "bundle", chargesLeft: null, quantity: 1, disguise: "", isHidden: false, isUnidentified: false, needsApproval: false, allowed: [], ...terms })).toMatchObject({ ok: true });
  return (await prisma.gameWorldLoot.findFirstOrThrow({ orderBy: { id: "desc" } })).id;
}
export async function putNodes(mill: Mill, nodes: readonly WorldNode[]) {
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, nodes.map((node) => edit(node.id, null, node)), null);
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
}
export const putChest = (mill: Mill) => putNodes(mill, [CHEST]);

export const findMagic = async (where: object): Promise<LootItemRef> => ({ kind: "magic", id: (await prisma.magicItem.findFirstOrThrow({ where: { ruleset: "RULES_2014", homebrewEntry: null, ...where }, orderBy: { magicItemId: "asc" } })).magicItemId });
export const findWeapon = async (name: "LONGSWORD", ruleset: "RULES_2014" | "RULES_2024" = "RULES_2014"): Promise<LootItemRef> => ({ kind: "weapon", id: (await prisma.weapon.findFirstOrThrow({ where: { name, ruleset } })).weaponId });

const SPIKES: SpellVolume = { shape: "cylinder", origin: [-15_000, 0, 8000], sizeFeet: 20, heightFeet: 5 };
/// Герой уже кинув закляття потай; повернута дія ставить його зону. Закляття тримається концентрацією.
export async function prepareSecretCast(mill: Mill, hero: Hero) {
  const rollKey = randomUUID();
  const spell = await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName: "Spike Growth", ruleset: "RULES_2014" } } });
  await prisma.persSpell.create({ data: { persId: hero.persId, spellId: spell.spellId, learnedAtLevel: 3 } });
  const worldCue = { sceneId: mill.sceneId, from: `hero:${hero.memberId}`, spell: "Spike Growth", volume: SPIKES, ruleset: "RULES_2014" as const };
  const roll = { d20Mode: null, modeSources: [], groups: [{ sides: 4, values: [3, 4] }], extra: [], bonus: 0, total: 7, check: null, worldCue };
  expect(await insertGameRollEvent(mill.sessionId, hero.userId, { idempotencyKey: rollKey, visibility: "SECRET", source: "CHARACTER", persId: hero.persId, label: "Шипи", roll, rolledAt: new Date(), target: null })).toMatchObject({ ok: true });
  return () => send(mill, hero.userId, { kind: "zone-cast", actor: hero.actor, spell: "spike-growth", volume: SPIKES, rollKey });
}
