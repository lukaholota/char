import { expect, it } from "vitest";
import { findInitials, listWorldPeople } from "@/components/games/world3d/actors/people";
import type { GameSessionView } from "@/server/db/game-sessions";

const buildMember = (heroId: number, userId: number, role: string, persId: number | null) => ({ heroId, userId, role, persId, name: `учасник ${heroId}`, persName: persId && `герой ${heroId}`, beastForm: null, avatarUrl: null, lifeState: { kind: "up" }, heroState: null, lasting: null, conditions: { conditions: [] } });
const player = buildMember(1, 20, "PLAYER", 11);
const listNames = (members: object[], myUserId = 10) => [...listWorldPeople({ members, creatures: [], combat: null, myUserId } as unknown as GameSessionView).values()].map(({ key, name, tone }) => [key, name, tone]);

it("усі герої майстра є у світі: для нього свої, для гравця союзники", () => {
  const members = [buildMember(5, 10, "GM", 15), buildMember(6, 10, "GM", 16), player];
  expect(listNames(members)).toEqual([["hero:5", "герой 5", "own"], ["hero:6", "герой 6", "own"], ["hero:1", "герой 1", "ally"]]);
  expect(listNames(members, 20).map(([, , tone]) => tone)).toEqual(["ally", "ally", "own"]);
});

it("майстер без героя у світ не потрапляє, гравець без героя лишається у списку", () => {
  expect(listNames([buildMember(4, 10, "GM", null), player, buildMember(2, 30, "PLAYER", null)])).toEqual([["hero:1", "герой 1", "ally"], ["hero:2", "учасник 2", "ally"]]);
});

it("герой у подобі звіра лишається собою: імʼя й портрет його, подоба — окремо", () => {
  const druid = { ...player, avatarUrl: "/hero.webp", beastForm: { name: "Людиноподібна мавпа", imageUrl: "/ape.webp" } };
  const [person] = listWorldPeople({ members: [druid], creatures: [], combat: null, myUserId: 10 } as unknown as GameSessionView).values();
  expect(person).toMatchObject({ name: "герой 1", imageUrl: "/hero.webp", form: { name: "Людиноподібна мавпа", imageUrl: "/ape.webp" } });
});

it("ініціали беруть лише літери й числа, а не дужки чи лапки", () => {
  expect(["Панас (ведмедосич)", "Панас", "«Кіт»", "Гоблін №2", " "].map(findInitials)).toEqual(["ПВ", "ПА", "КІ", "Г2", "?"]);
});
