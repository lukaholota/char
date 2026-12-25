import { describe, expect, it } from "vitest";
import { addOpening, OPENING_PRESETS, type OpeningPreset } from "@/rules/world3d/edit/openings";
import { EMPTY_RUNTIME, type BlockNode, type BridgeNode, type RoofNode, type SlabNode, type StairsNode, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import type { PropModel } from "@/rules/world3d/props";
import { buildNodeSolids } from "@/rules/world3d/solids";
import { createIds } from "./helpers";

const base = { id: "module", at: [0, 0, 0], yaw: 0, material: "ashlar" } as const satisfies Partial<WorldNode>;
const buildWall = (look: Partial<WallNode> = {}): WallNode => ({ ...base, kind: "wall", size: [4000, 3000, 300], openings: [], ...look });
const buildOpened = (preset: OpeningPreset): WallNode => addOpening(buildWall(), preset, 0, createIds())!.wall;
const buildSlab = (look: Partial<SlabNode> = {}): SlabNode => ({ ...base, kind: "slab", size: [4000, 200, 4000], holes: [], ...look });
const buildSteps = (look: Partial<StairsNode> = {}): StairsNode => ({ ...base, kind: "stairs", size: [1200, 3000, 3600], turn: "none", ...look });
const buildRoof = (shape: RoofNode["shape"]): RoofNode => ({ ...base, kind: "roof", size: [5000, 2000, 4000], shape });
const buildBridge = (style: BridgeNode["style"]): BridgeNode => ({ id: "module", at: [0, 0, 0], yaw: 0, kind: "bridge", size: [2000, 300, 8000], style, rise: 600 });
const buildBlock = (shape: BlockNode["shape"]): BlockNode => ({ ...base, kind: "block", size: [600, 3000, 600], shape });
const buildPiece = (model: PropModel): WorldNode => ({ id: "module", at: [0, 0, 0], yaw: 0, kind: "prop", model, scale: 1 });

/// Конструктивний модуль — частина споруди з власною формою. Інший матеріал, розмір чи дзеркальний поворот новим модулем не є.
const BUILDING_MODULES: Record<string, WorldNode> = {
  "Суцільна стіна": buildWall(), "Стіна із зубцями": buildWall({ top: "crenels" }), "Балюстрада": buildWall({ top: "rail" }), "Стіна з фронтоном": buildWall({ gable: 1500 }), "Фахверкова стіна": buildWall({ trim: "timber" }), "Стіна з кам'яним обрамленням": buildWall({ trim: "stone" }),
  "Стіна з дверима": buildOpened("door"), "Стіна з брамою": buildOpened("gate"), "Стіна з вікном": buildOpened("window"), "Стіна з бійницею": buildOpened("slit"), "Стіна з аркою": buildOpened("arch"),
  "Перекриття": buildSlab(), "Кругле перекриття": buildSlab({ isRound: true }), "Перекриття з отвором": buildSlab({ holes: [{ x: 0, z: 0, w: 1000, d: 1000 }] }), "Люк": { ...base, kind: "hatch", size: [1300, 90, 1300] },
  "Прямі сходи": buildSteps(), "Сходи з поворотом": buildSteps({ turn: "left" }), "Сходи з поруччям": buildSteps({ rail: true }), "Суцільні сходи": buildSteps({ isSolid: true }), "Драбина": { ...base, kind: "ladder", size: [620, 3000, 160] },
  "Двосхилий дах": buildRoof("gable"), "Шатровий дах": buildRoof("hip"), "Односхилий дах": buildRoof("shed"), "Склепіння": buildRoof("vault"),
  "Кам'яний міст": buildBridge("stone"), "Дощатий міст": buildBridge("planks"), "Мотузковий міст": buildBridge("rope"),
  "Стовп": buildBlock("box"), "Кругла колона": buildBlock("round"), "Скеля": buildBlock("rock"), "Пандус": buildBlock("wedge"), "Скельний шпиль": buildBlock("cone"),
  "Контрфорс": buildPiece("fortress-buttress"), "Ґанок": buildPiece("village-porch"), "Поруччя": buildPiece("village-railing"), "Димар": buildPiece("village-chimney"),
};

function describeForm(node: WorldNode): string {
  if (node.kind === "wall") return [node.kind, node.top, node.trim, !!node.gable, ...node.openings.map(({ kind, width, height, sill }) => [kind, width, height, sill])].join();
  if (node.kind === "slab") return [node.kind, !!node.isRound, node.holes.length > 0].join();
  if (node.kind === "stairs") return [node.kind, node.turn !== "none", !!node.rail, !!node.isSolid].join();
  if (node.kind === "roof" || node.kind === "block") return [node.kind, node.shape].join();
  if (node.kind === "bridge") return [node.kind, node.style].join();
  return node.kind === "prop" ? node.model : node.kind;
}

describe("конструктивні модулі", () => {
  it("їх щонайменше тридцять, і кожен має власну форму", () => {
    const forms = Object.values(BUILDING_MODULES).map(describeForm);
    expect(new Set(forms).size).toBe(forms.length);
    expect(forms.length).toBeGreaterThanOrEqual(30);
  });

  it("усі заготовки прорізів є в списку", () => {
    const listed = Object.values(BUILDING_MODULES).flatMap((node) => (node.kind === "wall" ? node.openings.map(({ width, height }) => `${width}×${height}`) : []));
    expect(listed.sort()).toEqual(Object.values(OPENING_PRESETS).map(({ width, height }) => `${width}×${height}`).sort());
  });

  it("інший матеріал, розмір чи дзеркальний поворот новим модулем не стає", () => {
    expect(describeForm({ ...buildWall(), material: "plaster", size: [9000, 5000, 400] })).toBe(describeForm(buildWall()));
    expect(describeForm(buildSteps({ turn: "right" }))).toBe(describeForm(buildSteps({ turn: "left" })));
  });

  it.each(Object.entries(BUILDING_MODULES))("«%s» приймає розбір, і в споруди є тіло: крізь драбину й під ґанком проходять", (name, node) => {
    expect(parseWorldNode(node)).not.toBeNull();
    expect(buildNodeSolids(node, EMPTY_RUNTIME).length > 0).toBe(name !== "Драбина" && name !== "Ґанок");
  });
});
