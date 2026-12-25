// @vitest-environment jsdom
import { Group, Scene } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CrewActor } from "@/components/games/world3d/actors/actor-crew";
import { WorldAim } from "@/components/games/world3d/session/world-aim";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import { useAreaCastStore, type AreaCast } from "@/lib/components/game/area-cast";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { buildWorldSpace } from "@/rules/world3d/space";
import { FIREBALL_AT, FIREBALL_FEET, FIREBALL_TARGETS, listHit, YARD_NODES } from "../../fixtures/world3d/fireball-yard";

vi.mock("@/components/games/world3d/aim-volume", () => ({ AimVolume: class { root = new Group(); guides = new Group(); show() {} hide() {} update() {} dispose() {} } }));

const actors = FIREBALL_TARGETS.map(({ name, at }, index) => ({ key: name, view: { at, size: "MEDIUM" }, person: { name, tone: "own", creatureId: null, persId: index + 1 } }) as unknown as CrewActor);
const listIds = (names: readonly string[]) => names.map((name) => FIREBALL_TARGETS.findIndex((target) => target.name === name) + 1);
const buildFireball = (ruleset: "RULES_2014" | "RULES_2024"): AreaCast => ({
  sessionId: 1,
  roll: { title: "Вогняна куля", actions: [{ key: "damage", label: "Шкода", count: 8, sides: 6, bonus: 0, isD20: false }], targetSave: { abilityName: "Спритності", dc: 15, spell: { engName: "Fireball", level: 3, ruleset } } },
  area: { name: "Вогняна куля", shape: "circle", sizeFeet: FIREBALL_FEET },
  isPlaced: true,
});
function openAim(ruleset: "RULES_2014" | "RULES_2024") {
  const cast = buildFireball(ruleset);
  const aim = new WorldAim({ stage: { shared: {}, scene: new Scene(), space: buildWorldSpace(YARD_NODES) } as unknown as WorldStage, sceneId: 3, listActors: () => actors, readScene: () => ({ zones: [], turnKey: null, isGm: true }), onCard: () => {} });
  useAreaCastStore.setState({ cast });
  aim.start(cast, null, FIREBALL_AT);
  aim.place(FIREBALL_AT);
  return aim;
}

afterEach(() => { useAreaCastStore.setState({ cast: null }); useDiceUIStore.getState().close(); });

describe("«Вогняна куля» з прицілу в кидок", () => {
  it.each(["RULES_2014", "RULES_2024"] as const)("%s: у кидок ідуть рівно ті, кого накрило", (ruleset) => {
    openAim(ruleset).confirm();
    expect(useDiceUIStore.getState().rollContext?.areaTargets).toEqual({ creatureIds: [], persIds: listIds(listHit(ruleset)) });
  });

  it("майстер знімає союзника — з кидка зникає лише він", () => {
    const [ally, ...others] = listHit("RULES_2014");
    const aim = openAim("RULES_2014");
    aim.toggle(ally);
    aim.confirm();
    expect(useDiceUIStore.getState().rollContext?.areaTargets?.persIds).toEqual(listIds(others));
  });
});
