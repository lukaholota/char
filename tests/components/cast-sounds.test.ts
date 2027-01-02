import { describe, expect, it, vi } from "vitest";

const mixer = vi.hoisted(() => {
  const cancel = vi.fn();
  return { cancel, play: vi.fn(() => cancel), begin: vi.fn(), setListener: vi.fn(), dispose: vi.fn() };
});
vi.mock("@/components/games/world3d/sound/sound-mixer", () => ({ SoundMixer: { open: () => mixer } }));

import { openCastSounds } from "@/components/games/world3d/sound/flat-cast-sounds";
import type { CastShow } from "@/rules/cast-show";
import { CLIPS } from "@/components/games/world3d/sound/sound-catalog";

const show = { presentation: { windupMs: 0, sounds: [{ name: Object.keys(CLIPS)[0], from: "impact", at: 0, gain: 1, place: "center" }] }, schedule: { impact: 500, impacts: [] }, source: null, aim: { x: 10, y: 0 }, field: null, marks: [], seed: 7 } as unknown as CastShow;

describe("openCastSounds", () => {
  it("дві мапи одного столу (звичайна й на весь екран) озвучують каст один раз", () => {
    const inline = openCastSounds(), fullscreen = openCastSounds();
    inline.play(show, 10);
    fullscreen.play(show, 10);
    expect(mixer.play).toHaveBeenCalledTimes(1);
    expect(mixer.play).toHaveBeenLastCalledWith(Object.keys(CLIPS)[0], expect.objectContaining({ bus: "magic", delay: 0.5, at: expect.objectContaining({ x: 3 }) }));

    fullscreen.close();
    expect(mixer.dispose).not.toHaveBeenCalled();
    inline.cancel(7);
    expect(mixer.cancel).toHaveBeenCalledTimes(1);
    inline.close();
    expect(mixer.dispose).toHaveBeenCalledTimes(1);
  });
});
