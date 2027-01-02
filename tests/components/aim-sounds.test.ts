// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { followAimSounds } from "@/components/games/world3d/sound/aim-sounds";
import type { SoundMixer } from "@/components/games/world3d/sound/sound-mixer";
import { useAreaCastStore, type AreaCast } from "@/lib/components/game/area-cast";
import { useMapTargetingStore, type MapTargeting } from "@/lib/components/game/map-targeting";

const roll = { title: "Вогняний заряд", actions: [], spell: { engName: "Fire Bolt", level: 0, ruleset: "RULES_2014" as const } };
const targeting = { sessionId: 1, maxPicks: 1, picks: [], isHeal: false, roll } satisfies MapTargeting;

describe("звук прицілювання", () => {
  it("готує закляття, поки обирають ціль, і стихає з вибором", () => {
    const cancel = vi.fn();
    const mixer = { play: vi.fn(() => cancel), preload: vi.fn() };
    const stop = followAimSounds(mixer as unknown as SoundMixer);

    useMapTargetingStore.setState({ targeting });
    useMapTargetingStore.setState({ targeting: { ...targeting, picks: [] } });
    expect(mixer.play.mock.calls.map(([name]: unknown[]) => name)).toEqual(["spell.fire-bolt.prepare", "spell.fire-bolt.aim"]);
    expect(cancel).not.toHaveBeenCalled();

    useMapTargetingStore.setState({ targeting: null });
    expect(cancel).toHaveBeenCalledTimes(2);

    useAreaCastStore.setState({ cast: { sessionId: 1, roll: { title: "Павутиння", actions: [] }, engName: "Web", area: { name: "Павутиння", shape: "square", sizeFeet: 20 }, isPlaced: false } satisfies AreaCast });
    expect(mixer.play).toHaveBeenCalledTimes(4);
    stop();
    expect(cancel).toHaveBeenCalledTimes(4);
    useAreaCastStore.setState({ cast: null });
  });
});
