import { Vector3, type Data3DTexture } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildLightVolume, buildLightVolumeSteps, type LightVolume } from "@/components/games/world3d/light-volume";
import { runSlice, type Steps } from "@/rules/world3d/movement/steps";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";

const readBytes = ({ light, occlusion }: LightVolume) => [light, occlusion].map((texture: Data3DTexture) => Buffer.from(texture.image.data!.buffer as ArrayBuffer));

describe("світло порціями", () => {
  it("рівна гола земля затінена однаково, і край карти не темніший за середину", () => {
    const flat = buildTerrainTiles({ corner: [-8000, 0, -8000], tiles: [1, 1], side: 16, cell: 1000, findHeight: () => 0, findPaint: () => "grass" });
    const { occlusion } = buildLightVolume(flat, EMPTY_RUNTIME, { min: new Vector3(-8, 0, -8), max: new Vector3(7, 0, 7) }, { isUnderground: false, daylight: 1 });
    const { data, width, height, depth } = occlusion.image as { data: Uint8Array; width: number; height: number; depth: number };
    for (let y = 0; y < height; y += 1) expect(new Set(Array.from({ length: width * depth }, (_, at) => data[((Math.floor(at / width) * height + y) * width + (at % width)) * 4])).size).toBe(1);
  });

  it("дві сцени, пораховані впереміш, дають ті самі байти, що й цілим куском", () => {
    const setting = { isUnderground: false, daylight: 0.5 };
    const bounds = { min: new Vector3(-10, -5, -9), max: new Vector3(10, 11, 9) };
    const scenes = ["Таверна", "Кузня"].map((name) => LIBRARY_ASSEMBLIES.find((assembly) => assembly.name === name)!.build());
    const builds = scenes.map((nodes) => buildLightVolumeSteps(nodes, EMPTY_RUNTIME, bounds, setting));
    const volumes: LightVolume[] = [];
    while (volumes.filter(Boolean).length < builds.length) builds.forEach((steps, index) => { const { done, value } = steps.next(); if (done && value) volumes[index] = value; });
    scenes.forEach((nodes, index) => {
      const whole = readBytes(buildLightVolume(nodes, EMPTY_RUNTIME, bounds, setting));
      readBytes(volumes[index]).forEach((bytes, layer) => expect(bytes.equals(whole[layer])).toBe(true));
    });
  }, 60_000);

  it("порція спиняється, щойно вийшов час, а наступна йде далі", () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const seen: number[] = [];
    const steps = (function* (): Steps<void> { for (let step = 0; step < 5; step += 1) { seen.push(step); now += 2; yield; } })();
    expect(runSlice(steps, 6)).toBeNull();
    expect(seen).toEqual([0, 1, 2]);
    expect(runSlice(steps, 6)).not.toBeNull();
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    vi.restoreAllMocks();
  });
});

describe("світло після правки", () => {
  type Stage = { volume: object | null; lateLight: Steps<void> | null; showLight: (steps: Steps<void>) => void; dropLateLight: () => void };
  const buildStage = (volume: object | null) => Object.assign(Object.create(WorldStage.prototype) as Stage, { volume, lateLight: null });
  const countSteps = (seen: string[], name: string) => (function* (): Steps<void> { seen.push(`${name}1`); yield; seen.push(`${name}2`); })();

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("перший вхід чекає на готове світло, а далі воно лишається на кадри", () => {
    const seen: string[] = [];
    buildStage(null).showLight(countSteps(seen, "вхід"));
    expect(seen).toEqual(["вхід1", "вхід2"]);
    const stage = buildStage({});
    stage.showLight(countSteps(seen, "правка"));
    vi.runAllTimers();
    expect(seen).toHaveLength(2);
    expect(stage.lateLight).not.toBeNull();
  });

  it("нова правка посеред обчислення скасовує старе", () => {
    const seen: string[] = [];
    const stage = buildStage({});
    stage.showLight(countSteps(seen, "стара"));
    vi.runAllTimers();
    stage.lateLight!.next();
    stage.showLight(countSteps(seen, "нова"));
    expect(stage.lateLight).toBeNull();
    vi.runAllTimers();
    while (!stage.lateLight!.next().done);
    expect(seen).toEqual(["стара1", "нова1", "нова2"]);
  });

  it("правка, скасована до початку, не починається", () => {
    const stage = buildStage({});
    stage.showLight(countSteps([], "правка"));
    stage.dropLateLight();
    vi.runAllTimers();
    expect(stage.lateLight).toBeNull();
  });
});
