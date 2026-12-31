import { beforeEach, describe, expect, it } from "vitest";
import { showRoomTab, useRoomTabStore } from "@/components/games/room-tabs";
import { markOpenWorldScene } from "@/lib/components/game/open-room-roll";
import { openCantripCast } from "@/lib/components/game/open-spell-cast";

const mageHand = { engName: "Mage Hand", name: "Чарівна рука", ruleset: "RULES_2014" } as const;

beforeEach(() => {
  markOpenWorldScene(null);
  showRoomTab("hero");
});

describe("заклинання без кубиків з листа", () => {
  it("у 3D-світі показує мапу, щоб гравець побачив своє заклинання", () => {
    markOpenWorldScene(1);
    openCantripCast(mageHand, null);
    expect(useRoomTabStore.getState().tab).toBe("map");
  });

  it("без 3D-світу лишає гравця на листі", () => {
    openCantripCast(mageHand, null);
    expect(useRoomTabStore.getState().tab).toBe("hero");
  });
});
