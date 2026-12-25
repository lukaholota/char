// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EditorContext } from "@/components/games/world3d/editor/panels/use-editor";
import type { WorldEditor } from "@/components/games/world3d/editor/world-editor";
import { CreatureModelUpdate } from "@/components/games/world3d/workshop/import/CreatureModelUpdate";
import { announceModelChange } from "@/components/games/world3d/workshop/import/newer-version";
import { NodeModelUpdate } from "@/components/games/world3d/workshop/import/NodeModelUpdate";
import { ModelReport } from "@/components/games/world3d/workshop/import/ModelReport";
import { listSkeletonParts } from "@/components/games/world3d/workshop/import/skeleton-parts";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { inspectModel } from "@/rules/world3d/assets/inspect-model";
import type { AssetNode } from "@/rules/world3d/nodes";
import { draftMannequin, listMixamoJoints } from "../../rules/world3d/assets/build-glb";

const { client, changeNodes } = vi.hoisted(() => ({ client: { readCampaignModels: vi.fn(), changeCreatureModel: vi.fn() }, changeNodes: vi.fn() }));
vi.mock("@/components/games/world3d/assets/library-client", async (load) => ({ ...(await load<object>()), ...client }));
vi.mock("@/components/games/world3d/editor/editor-actions", () => ({ changeNodes }));

const WORLD = { sessionId: 3, sceneId: 9 };
const NODE = { id: "asset-1", kind: "asset", assetId: 7, version: 1, at: [0, 0, 0], yaw: 0, size: [2000, 1000, 1000], scale: 2 } as unknown as AssetNode;
const offer = (version: number, sizeMm = [3000, 1500, 1500]) => client.readCampaignModels.mockResolvedValue([{ assetId: 7, version, report: { sizeMm } }]);
const settle = () => act(async () => undefined);
const showNode = (node = NODE) => render(<EditorContext.Provider value={{ session: { context: { world: WORLD } } } as unknown as WorldEditor}><NodeModelUpdate node={node} /></EditorContext.Provider>);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("річ на сцені оновлює версію й розмір одним кроком, а власний масштаб лишає", async () => {
  offer(3);
  showNode();
  fireEvent.click(await screen.findByRole("button", { name: "Оновити до версії 3" }));
  const [, , nodes, edit] = changeNodes.mock.calls[0];
  expect(nodes).toEqual([NODE]);
  expect(edit(NODE)).toEqual({ ...NODE, version: 3, size: [3000, 1500, 1500] });
});

it("замкнену річ і завелику версію не оновлює", async () => {
  offer(2);
  showNode({ ...NODE, isLocked: true });
  expect(((await screen.findByRole("button")) as HTMLButtonElement).disabled).toBe(true);
  cleanup();
  offer(2, [61_000, 100, 100]);
  showNode();
  await screen.findByText(/більша за 60 м/);
  expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
});

it("найновіша версія кнопки не має, а щойно завантажена додає її без перезавантаження", async () => {
  offer(1);
  showNode();
  await settle();
  expect(screen.queryByRole("button")).toBeNull();
  offer(2);
  act(announceModelChange);
  await screen.findByRole("button", { name: "Оновити до версії 2" });
});

it("істота оновлюється окремою дією майстра", async () => {
  offer(2);
  client.changeCreatureModel.mockResolvedValue({ ok: true });
  const onSaved = vi.fn();
  render(<CreatureModelUpdate world={WORLD} creatureId={5} model={{ assetId: 7, version: 1 }} onSaved={onSaved} />);
  expect(client.changeCreatureModel).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "Оновити до версії 2" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(client.changeCreatureModel).toHaveBeenCalledWith(WORLD, 5, 7);
});

it("істота без моделі не питає сервер", async () => {
  render(<CreatureModelUpdate world={WORLD} creatureId={5} model={null} onSaved={vi.fn()} />);
  await settle();
  expect(client.readCampaignModels).not.toHaveBeenCalled();
});

it("звіт про скелет розкладає відсутні кістки за частинами тіла", () => {
  const parts = listSkeletonParts({ rig: "file", bones: 12, missing: ["таз", "ліва кисть"] })!;
  expect(parts.filter(({ missing }) => missing.length)).toEqual([{ name: "Таз", missing: ["таз"] }, { name: "Кисті під зброю", missing: ["ліва кисть"] }]);
  expect(listSkeletonParts({ rig: "room", bones: 52 })!.every(({ missing }) => missing.length === 0)).toBe(true);
  expect(listSkeletonParts({ rig: "file", bones: 12 })).toBeNull();
  expect(listSkeletonParts({ rig: null, bones: 0, missing: [] })).toBeNull();
});

it("несумісний скелет: автор бачить, що модель стоятиме нерухомо й яких частин тіла бракує", () => {
  const armless = inspectModel(draftMannequin(listMixamoJoints().filter(({ name }) => !/Arm|Hand/.test(name))).build(), "character", DEFAULT_FITS.character);
  if (!armless.ok) throw new Error(armless.reason);
  render(<ModelReport report={armless.report} purpose="character" />);
  expect(screen.getByText("Скелет не підходить: модель стоятиме статичною фігуркою.")).toBeTruthy();
  expect(screen.getByText(/Скелет не схожий на людський, а власних рухів у файлі немає/)).toBeTruthy();
  expect(screen.getByText("Руки").parentElement!.textContent).toBe("Рукинемає: ліве плече, праве плече, ліве передпліччя, праве передпліччя");
  expect(screen.getByText("Ноги").parentElement!.textContent).toBe("Ногизнайдено");
});
