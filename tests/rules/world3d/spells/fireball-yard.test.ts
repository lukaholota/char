import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildWorldSpace } from "@/rules/world3d/space";
import { isSpreading } from "@/rules/world3d/spread";
import { isBodyInVolume } from "@/rules/world3d/volumes";
import { FIREBALL_AT, FIREBALL_FEET, FIREBALL_TARGETS, listHit, YARD_NODES } from "../../../fixtures/world3d/fireball-yard";

const space = buildWorldSpace(YARD_NODES);
const volume = { shape: "sphere", origin: FIREBALL_AT, sizeFeet: FIREBALL_FEET } as const;

describe("кого накриває «Вогняна куля»", () => {
  it.each(["RULES_2014", "RULES_2024"] as const)("%s: еталонний список", (ruleset) => {
    const isAround = isSpreading(ruleset, "fireball");
    const hit = FIREBALL_TARGETS.filter(({ at }) => isBodyInVolume(volume, { at, body: findActorBody("MEDIUM") }, space, isAround));
    expect(hit.map(({ name }) => name)).toEqual(listHit(ruleset));
  });

  it.each(["RULES_2014", "RULES_2024"] as const)("%s: підлога ціла й на лінії краю отвору", (ruleset) => {
    const body = findActorBody("MEDIUM");
    const leaks = [-4001, -4000, -3999, -3000, -2001, -2000, -1999].filter((z) => isBodyInVolume({ ...volume, origin: [-2400, 1000, z] }, { at: [-2400, -3000, z], body }, space, isSpreading(ruleset, "fireball")));
    expect(leaks).toEqual([]);
  });
});
