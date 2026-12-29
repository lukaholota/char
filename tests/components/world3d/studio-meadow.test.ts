import { Group } from "three";
import { beforeEach, expect, it, vi } from "vitest";
import { StudioStage } from "@/components/games/world3d/hero/studio-stage";
import { loadMeadow } from "@/components/games/world3d/hero/studio-meadow";

vi.mock("@/components/games/world3d/open-renderer", () => ({ openRenderer: () => ({ shadowMap: {}, info: {}, dispose() {}, forceContextLoss() {} }) }));
vi.mock("@/components/games/world3d/post", () => ({ PostPipeline: class { exposure = 0; grade = []; dispose() {} } }));
vi.mock("@/components/games/world3d/hero/studio-meadow", async (load) => ({
  ...(await load<object>()),
  loadMeadow: vi.fn(),
  StudioMeadow: class { group = new Group(); environment = { texture: "галявина" }; dispose() {} },
}));

const load = vi.mocked(loadMeadow);
const openStage = (quality?: "high" | "light") => new StudioStage({} as HTMLCanvasElement, quality);
beforeEach(() => {
  load.mockReset().mockResolvedValue({ close() {} } as ImageBitmap);
  vi.spyOn(StudioStage.prototype as unknown as { bakeEnvironment: () => object }, "bakeEnvironment").mockReturnValue({ texture: "студія", dispose() {} });
});

it("денне світло стає галявиною, портрет знімається в студії, а обране світло вертається без другого завантаження", async () => {
  const stage = openStage("high");
  await stage.setLight("day");
  expect(stage.scene.environment).toBe("галявина");
  void stage.setLight("studio");
  expect(stage.scene.environment).toBe("студія");
  void stage.setLight("day");
  expect(stage.scene.environment).toBe("галявина");
  expect(load).toHaveBeenCalledTimes(1);
});

it("панорама приїхала, коли вже обрано студію: студія лишається", async () => {
  const stage = openStage("light");
  const coming = stage.setLight("night");
  void stage.setLight("studio");
  await coming;
  expect(stage.scene.environment).toBe("студія");
});

it("без файлу панорами герой лишається в студії, і нічого не падає", async () => {
  load.mockRejectedValue(new Error("404"));
  vi.spyOn(console, "warn").mockReturnValue();
  const stage = openStage("high");
  await expect(stage.setLight("day")).resolves.toBeUndefined();
  expect(stage.scene.environment).toBe("студія");
});

it("студії істот та імпорту панорами не просять", async () => {
  await openStage().setLight("day");
  expect(load).not.toHaveBeenCalled();
});

it.each([["evening", "night"], ["night", "day"]] as const)("%s лежить на панорамі %s", async (light, shot) => {
  await openStage("high").setLight(light);
  expect(load).toHaveBeenCalledWith(shot, "high");
});
