// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dropVolumePreviews, previewLayerVolume, SceneAmbience } from "@/components/games/use-scene-ambience";
import type { GameSessionView } from "@/server/db/game-sessions";

const layer = vi.hoisted(() => ({ setVolume: vi.fn(), stop: vi.fn() }));
const startAmbientLayer = vi.hoisted(() => vi.fn(() => layer));
vi.mock("@/lib/components/game/scene-sounds", () => ({ startAmbientLayer, startSceneTrack: vi.fn(() => null) }));

const view = { viewedSceneId: 1, ambience: [{ key: "cave", volume: 60 }] } as unknown as GameSessionView;

describe("SceneAmbience volume preview", () => {
  beforeEach(() => vi.clearAllMocks());

  it("plays the dragged volume (device volume 70%) on this device and returns to the shared one after release", () => {
    render(<SceneAmbience view={view} />);
    expect(startAmbientLayer).toHaveBeenCalledWith("cave", expect.closeTo(0.42));
    act(() => previewLayerVolume("cave", 20));
    expect(layer.setVolume).toHaveBeenLastCalledWith(expect.closeTo(0.14));
    act(() => dropVolumePreviews());
    expect(layer.setVolume).toHaveBeenLastCalledWith(expect.closeTo(0.42));
  });
});
