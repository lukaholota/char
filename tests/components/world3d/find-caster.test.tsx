// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import type { CrewActor } from "@/components/games/world3d/actors/actor-crew";
import { findCaster, findOwnHeroKey } from "@/components/games/world3d/session/find-caster";
import { showSheetPers, useSheetPersStore } from "@/lib/stores/sheetPersStore";

const buildActor = (key: string, persId: number | null) => ({ key, person: { persId } }) as unknown as CrewActor;
const [kael, torvald, wolf] = [buildActor("hero:1", 7), buildActor("hero:2", 8), buildActor("creature:5", null)];
const crew = { list: () => [kael, torvald, wolf], find: (key: string | null) => [kael, torvald, wolf].find((actor) => actor.key === key) ?? null };
const roll = { title: "Вогняна куля", actions: [] };
const findChosen = () => torvald;

afterEach(() => useSheetPersStore.setState({ pers: null }));

it("чаклує герой відкритого листа, а не вибраний у світі", () => {
  showSheetPers({ persId: 7, name: "Каель" });
  expect(findCaster(roll, crew, findChosen)).toBe(kael);
});

it("герой листа, якого немає у світі, не підмінюється вибраним", () => {
  showSheetPers({ persId: 99, name: "Гість" });
  expect(findCaster(roll, crew, findChosen)).toBeNull();
});

it("закляття зі статблоку належить істоті, хоч би чий лист відкрито", () => {
  showSheetPers({ persId: 7, name: "Каель" });
  expect(findCaster({ ...roll, isCreatureRoll: true, fromCreatureId: 5 }, crew, findChosen)).toBe(wolf);
  expect(findCaster({ ...roll, isCreatureRoll: true }, crew, findChosen)).toBe(torvald);
});

it("без листа чаклує вибраний", () => expect(findCaster(roll, crew, findChosen)).toBe(torvald));

const members = [{ userId: 1, heroId: 9, persId: null }, { userId: 1, heroId: 4, persId: 14 }, { userId: 1, heroId: 5, persId: 15 }, { userId: 2, heroId: 1, persId: 7 }] as never;
const findOwn = (myRole: "GM" | "PLAYER", myUserId: number, placed = ["hero:1", "hero:4", "hero:5"]) => findOwnHeroKey({ members, myRole, myUserId }, (key) => placed.includes(key));

it("свій герой майстра — той, чий лист відкрито; без листа чи поза світом його немає", () => {
  expect(findOwn("GM", 1)).toBeNull();
  showSheetPers({ persId: 15, name: "Мірель" });
  expect(findOwn("GM", 1)).toBe("hero:5");
  expect(findOwn("GM", 1, ["hero:4"])).toBeNull();
  showSheetPers({ persId: 7, name: "Каель" });
  expect(findOwn("GM", 1)).toBeNull();
});

it("гравець має свого героя, хоч би чий лист відкрито", () => {
  expect(findOwn("PLAYER", 2)).toBe("hero:1");
  showSheetPers({ persId: 15, name: "Мірель" });
  expect(findOwn("PLAYER", 2)).toBe("hero:1");
  expect(findOwn("PLAYER", 2, [])).toBeNull();
});
