import { describe, expect, it } from "vitest";
import { findCreatureByKey } from "@/lib/bestiaryData";
import { findStatblockTokenSize, MAP_CREATURE_LIMITS } from "@/rules/game-map-creatures";
import { findCreatureModel, listCreatureKeys } from "@/rules/world3d/creatures/creature-registry";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { DEMO_CASTS, planDemoCast, type DemoTemplate } from "@/rules/world3d/templates/demo-cast";

const findEntry = (key: string) => findCreatureByKey(key, "RULES_2014") ?? findCreatureByKey(key, "RULES_2024");
const findSize = (key: string) => findStatblockTokenSize(findEntry(key)?.size);
const readLook = (key: string) => { const model = findCreatureModel(key); return model && `${model.body}/${model.dyes}`; };

describe.each(Object.keys(DEMO_CASTS) as DemoTemplate[])("демо-склад «%s»", (template) => {
  const wanted = DEMO_CASTS[template].flatMap(({ creatures }) => creatures.flatMap(([key, count]) => Array<string>(count).fill(key)));
  const space = buildWorldSpace(buildWorldFromTemplate(template).nodes);
  const cast = planDemoCast(template, space, findSize);

  it("кожній істоті знаходиться вільне місце", () => {
    expect(cast.map(({ creatureKey }) => creatureKey)).toEqual(wanted);
    expect(cast.every(({ at }) => space.isBodyClear(at, { radius: 200, height: 500 }))).toBe(true);
  });

  it.runIf(template === "salt" || template === "mill")("показує кожну звірину модель у кожній її барві", () => {
    const shown = new Set(wanted.map(readLook));
    const missing = listCreatureKeys().filter((key) => !shown.has(readLook(key)) && !(template === "salt" && key === "ogre-zombie"));
    expect(missing).toEqual([]);
  });

  it("знає кожну істоту й лишає майстрові місце", () => {
    expect(wanted.filter((key) => !findEntry(key))).toEqual([]);
    expect(cast.length).toBeLessThanOrEqual(MAP_CREATURE_LIMITS.perScene - 10);
  });

  it("у бою є обидві сторони, і камера стає на загін", () => {
    expect(cast.some(({ isFighting, isAlly }) => isFighting && !isAlly)).toBe(true);
    expect(cast[0]).toMatchObject({ isAlly: true, isFighting: true });
  });
});
