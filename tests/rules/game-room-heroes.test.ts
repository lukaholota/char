import { describe, expect, it } from "vitest";

import { findRoomPeople, findShownHeroPersId, listSheetPersIds, selectPartyMembers } from "@/rules/game-room-heroes";

describe("герої кімнати", () => {
  it("людей рахує по одному, скільки б героїв вони не вели", () => {
    const members = [{ userId: 1, heroSlot: 0 }, { userId: 1, heroSlot: 1 }, { userId: 2, heroSlot: 0 }];

    expect(findRoomPeople(members).map((member) => member.userId)).toEqual([1, 2]);
  });

  it("показує запитаного героя, якщо він мій", () => {
    expect(findShownHeroPersId("20", [10, 20])).toBe(20);
  });

  it.each([["30"], ["abc"], [null], [""]])("на «%s» показує першого свого героя", (requested) => {
    expect(findShownHeroPersId(requested, [10, 20])).toBe(10);
  });

  it("без героїв листа немає", () => {
    expect(findShownHeroPersId("20", [])).toBeNull();
    expect(findShownHeroPersId(null, [])).toBeNull();
  });

  const members = [{ userId: 1, persId: 10 }, { userId: 2, persId: 20 }, { userId: 2, persId: 21 }, { userId: 3, persId: null }];

  it("майстру відкриває листи всіх героїв кімнати, своїх першими", () => {
    expect(listSheetPersIds({ myRole: "GM", myUserId: 1, myPersIds: [10], members })).toEqual([10, 20, 21]);
    expect(listSheetPersIds({ myRole: "GM", myUserId: 3, myPersIds: [], members })).toEqual([10, 20, 21]);
  });

  it("гравцю — лише його героїв", () => {
    expect(listSheetPersIds({ myRole: "PLAYER", myUserId: 2, myPersIds: [20, 21], members })).toEqual([20, 21]);
  });
});

describe("партії кампанії", () => {
  const buildMember = (userId: number, heroSlot: number, partyId: number | null, role = "PLAYER") => ({ userId, role, heroSlot, partyId, persId: userId * 10 + heroSlot, pers: { name: `Герой ${userId}-${heroSlot}` } });
  const gm = { ...buildMember(1, 0, null, "GM"), persId: null, pers: null };
  const members = [gm, buildMember(2, 0, 100), buildMember(3, 0, 200), buildMember(4, 0, 100), buildMember(4, 1, 200), buildMember(5, 0, null)];
  const listHeroes = (activePartyId: number | null, viewerUserId: number) => selectPartyMembers(members, activePartyId, viewerUserId).map(({ userId, persId }) => [userId, persId]);

  it("показує героїв активної партії й тих, хто грає в усіх", () => {
    expect(listHeroes(100, 1)).toEqual([[1, null], [2, 20], [4, 40], [5, 50]]);
  });

  it("людина з героєм в обох партіях лишається, а її прихований герой — ні", () => {
    expect(listHeroes(200, 1)).toEqual([[1, null], [3, 30], [4, null], [4, 41], [5, 50]]);
  });

  it("гравець іншої партії бачить себе без героя", () => {
    expect(listHeroes(200, 2)).toContainEqual([2, null]);
    expect(listHeroes(200, 3)).not.toContainEqual([2, null]);
  });

  it("майстер з героєм іншої партії лишається в кімнаті", () => {
    expect(selectPartyMembers([buildMember(1, 0, 100, "GM")], 200, 9)).toMatchObject([{ userId: 1, persId: null, pers: null }]);
  });

  it("без партій видно всіх", () => {
    const unsorted = members.map((member) => ({ ...member, partyId: null }));
    expect(selectPartyMembers(unsorted, null, 1)).toEqual(unsorted);
  });
});
