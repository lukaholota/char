import { buildSpellSlug } from "@/lib/spell-link";
import { findStatblockTokenSize, MAP_CREATURE_LIMITS } from "@/rules/game-map-creatures";
import { canSummon } from "@/rules/summon-spells";
import { findActorBody } from "@/rules/world3d/actor-body";
import { checkSummon, NO_ROOM, UNSEEN_PLACE } from "@/rules/world3d/combat/summon-place";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { toMm } from "@/rules/world3d/units";
import { listSolidZones } from "@/rules/world3d/zone-space";
import { createSceneCreatures } from "@/server/db/game-map-creatures";
import { findPlaceBesideUnseen, isPlaceSeen } from "@/server/db/game-world-moves";
import { callGm, findTrapUnder } from "@/server/db/game-world-passages";
import { findActor, isInTurn, listOccupants, placeActor, PlanRefusal, refuse, refuseIdle, type Plan, type Planned, type Scene } from "@/server/db/game-world-scene";
import { canCommandActor } from "@/server/db/game-worlds";
import { findRoomCreature } from "@/server/db/room-creatures";

/// Істота зʼявляється одразу на своєму місці. Чи має герой це закляття, кімната не звіряє, як і на пласкій мапі: сувої, риси й Пакт ланцюга лишаються за столом.
export async function planSummon(scene: Scene, { actor: ref, spellEngName, creatureKey, goal }: Extract<WorldCommand, { kind: "summon" }>): Promise<Planned> {
  const { sessionId, sceneId, viewer, combat, space, zones } = scene;
  const caster = findActor(scene, ref);
  if (!caster) return refuse("gone");
  if (!canCommandActor(caster, viewer)) return refuse("forbidden");
  if (combat && !viewer.isGm && !isInTurn(scene, caster)) return refuse("out_of_turn");
  const refusal = refuseIdle(scene, caster);
  if (refusal) return refusal;
  const { ruleset } = caster;
  const profile = findSpatialProfile(ruleset, buildSpellSlug(spellEngName));
  const creature = canSummon(ruleset, spellEngName, creatureKey) ? await findRoomCreature(creatureKey, ruleset) : null;
  if (!profile || !creature) return refuse("invalid", "Це закляття такої істоти не кличе");
  const body = findActorBody(findStatblockTokenSize(creature.size));
  const occupants = [...listOccupants(scene, null, caster.isAlly), ...listSolidZones(zones)];
  const check = checkSummon(space, { caster, body, goal, profile, occupants, zones });
  if (!check.ok) return refuse(check.reason, check.text);
  if (!viewer.isGm && profile.blockedBy.includes("sight") && !(await isPlaceSeen(scene, caster, check.place.at, body))) return refuse("blocked", UNSEEN_PLACE);
  const place = findPlaceBesideUnseen(scene, caster, check.place, toMm(profile.rangeFeet), body, occupants);
  if (!place) return refuse("blocked", NO_ROOM);
  let creatureId = 0;
  const plan: Plan = {
    changesRoom: true,
    apply: async (tx) => {
      const ids = await createSceneCreatures(tx, { id: sceneId, sessionId }, { creatureKey, ruleset, count: 1, customName: null }, creature.hp, { controllerMemberId: ref.memberId });
      if (!ids) throw new PlanRefusal("occupied", `На сцені вже ${MAP_CREATURE_LIMITS.perScene} істот — попросіть майстра прибрати зайвих`);
      [creatureId] = ids;
      await placeActor(tx, scene, { kind: "creature", creatureId }, place.at, place.supportId);
      return { message: creature.name };
    },
  };
  return callGm(plan, findTrapUnder(scene, { isAlly: true }, place.at), () => ({ kind: "creature", creatureId }));
}
