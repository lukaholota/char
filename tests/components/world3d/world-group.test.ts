import { describe, expect, it, vi } from "vitest";

import { WorldGroup } from "@/components/games/world3d/session/world-group";

const stand = (key: string, x: number, isFoe = false) => ({ key, person: { name: key, isDown: false }, view: { at: [x, 0, 0], isFoe, canMove: true, size: "MEDIUM" } });

function gather(actors: ReturnType<typeof stand>[]) {
  const setState = vi.fn();
  const kit = { stage: { scene: { add: () => {} } }, crew: { list: () => actors, find: (key: string) => actors.find((actor) => actor.key === key) ?? null }, sync: { snapshot: { zones: [] } }, hud: { getState: () => ({ problem: null }), setState } };
  const group = new WorldGroup(kit as unknown as ConstructorParameters<typeof WorldGroup>[0]);
  return { group, readCard: () => setState.mock.lastCall?.[0].group };
}

describe("вести разом", () => {
  const actors = [stand("creature:knight", 0), stand("creature:guard", 2000), stand("creature:scout", 40_000), stand("creature:kobold", 1000, true), stand("hero:near", 3000), stand("hero:far", 60_000)];

  it("бере союзників поруч, а далеких лише пропонує", () => {
    const { group, readCard } = gather(actors);
    group.start("creature:knight");
    expect(group.listKeys()).toEqual(["creature:knight", "hero:near", "creature:guard"]);
    expect(readCard().others.map(({ key }: { key: string }) => key)).toEqual(["creature:scout", "hero:far"]);
  });

  it("від героя бере всіх героїв, де б вони не стояли", () => {
    const { group } = gather(actors);
    group.start("hero:near");
    expect(group.listKeys()).toEqual(["hero:near", "hero:far", "creature:knight", "creature:guard"]);
  });

  it("ворогів водить окремо від загону", () => {
    const { group, readCard } = gather(actors);
    group.start("creature:kobold");
    expect(group.listKeys()).toEqual(["creature:kobold"]);
    expect(readCard().others).toEqual([]);
  });
});
