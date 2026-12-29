import { describe, expect, it } from "vitest";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { projectWorldForPlayer, type UndecidedPlayerField } from "@/rules/world3d/projection";
import { buildMillWorld } from "@/rules/world3d/templates/mill";

const SECRET = "ТАЄМНИЦЯ";
const size: [number, number, number] = [1000, 1000, 1000];
const place = { at: [0, 0, 0] as [number, number, number], yaw: 0 };
const EVERY_KIND: { [Kind in WorldNode["kind"]]: Extract<WorldNode, { kind: Kind }> } = {
  terrain: { id: "n-terrain", kind: "terrain", ...place, cell: 1000, columns: 1, rows: 1, heights: [0, 0, 0, 0], paint: "a" },
  cut: { id: "n-cut", kind: "cut", ...place, size },
  water: { id: "n-water", kind: "water", ...place, size, style: "river" },
  slab: { id: "n-slab", kind: "slab", ...place, size, material: "planks", holes: [], isRound: true },
  wall: { id: "n-wall", kind: "wall", ...place, size, material: "brick", trim: "stone", top: "crenels", gable: 900, openings: [{ id: "o", kind: "door", at: 0, width: 900, height: 2000, sill: 0, isOpen: true, hinge: "right", swing: "in", leaves: 1 }, { id: "w", kind: "window", at: 0, width: 900, height: 900, sill: 900, hasCurtain: true, isCurtained: true }] },
  stairs: { id: "n-stairs", kind: "stairs", ...place, size, material: "timber", turn: "left", isSolid: true, rail: true },
  ladder: { id: "n-ladder", kind: "ladder", ...place, size, material: "timber" },
  roof: { id: "n-roof", kind: "roof", ...place, size, material: "thatch", shape: "hip" },
  bridge: { id: "n-bridge", kind: "bridge", ...place, size, style: "rope", rise: 100, drop: 20 },
  block: { id: "n-block", kind: "block", ...place, size, material: "rock", shape: "box", picture: "library/objects/cart-wood-a1", pictureFrame: [100, 200, 500, 600], isSeeThrough: true },
  hatch: { id: "n-hatch", kind: "hatch", ...place, size, material: "timber", isOpen: true },
  prop: { id: "n-prop", kind: "prop", ...place, model: "chest", scale: 1, stretch: [1.4, 0.7], tint: 5, tilt: { pitch: 90, roll: -12.5 }, pulls: [] },
  light: { id: "n-light", kind: "light", ...place, style: "torch", color: 1, power: 2, reach: 900, isOff: true },
  zone: { id: "n-zone", kind: "zone", ...place, size, use: "entrance" },
  asset: { id: "n-asset", kind: "asset", ...place, assetId: 7, version: 1, size, scale: 1, isPassable: true },
};
const nodes = Object.values(EVERY_KIND);
const project = (list: WorldNode[], settings = DEFAULT_WORLD_SETTINGS) => projectWorldForPlayer({ settings, nodes: list }, EMPTY_RUNTIME).document;

describe("що гравець бачить у документі", () => {
  it("усе видиме доходить без змін", () => {
    expect(project(nodes).nodes).toEqual(nodes);
    expect(projectWorldForPlayer(buildMillWorld(), EMPTY_RUNTIME).document.nodes.length).toBeGreaterThan(150);
  });

  it.each(nodes.map((node) => [node.kind, node] as const))("%s: ні чинне поле майстра, ні ще невідоме до гравця не доходить", (_kind, node) => {
    const everyFieldIsDecided: [UndecidedPlayerField] extends [never] ? true : UndecidedPlayerField = true;
    expect(everyFieldIsDecided).toBe(true);
    const marked = {
      ...node, name: SECRET, group: SECRET, level: SECRET, isLocked: true, isBarred: true, futureSecret: SECRET, target: { zone: SECRET }, trap: { dc: 13 },
      ...(node.kind === "prop" ? { pulls: ["n-hatch"] } : {}),
      ...(node.kind === "wall" ? { openings: node.openings.map((opening) => ({ ...opening, isBarred: true, futureSecret: SECRET })) } : {}),
    } as unknown as WorldNode;
    expect(project([marked]).nodes).toEqual([node]);
  });

  it("зону звуку гравець отримує цілою, таємну — ні, доки майстер її не відкриє", () => {
    const zone: WorldNode = { ...EVERY_KIND.zone, id: "tavern-noise", use: "sound", sound: { key: "tavern", volume: 70, reachMm: 6000 } };
    const secret: WorldNode = { ...zone, id: "crypt-noise", sound: { key: "cave", volume: 40, reachMm: 0 }, isSecret: true };
    expect(project([zone, secret]).nodes).toEqual([zone]);
    expect(JSON.stringify(project([zone, secret]))).not.toMatch(/crypt-noise|cave/);
    expect(projectWorldForPlayer({ settings: DEFAULT_WORLD_SETTINGS, nodes: [secret] }, { ...EMPTY_RUNTIME, revealed: [secret.id] }).document.nodes).toMatchObject([{ id: secret.id, sound: secret.sound }]);
  });

  it("з налаштувань зникає невідоме, назви поверхів і поверх, де гравцеві нічого не видно", () => {
    const levels = [
      { id: "attic", name: `Горище ${SECRET}`, fromMm: 3000, toMm: 6000 },
      { id: "hall", name: SECRET, fromMm: 0, toMm: 3000 },
      { id: "crypt", name: SECRET, fromMm: -3000, toMm: 0 },
    ];
    const cellar: WorldNode = { ...EVERY_KIND.slab, id: "cellar", at: [0, -2000, 0], isSecret: true };
    const attic: WorldNode = { ...EVERY_KIND.slab, id: "attic-floor", at: [0, 3000, 0] };
    const { settings } = project([...nodes, cellar, attic], { ...DEFAULT_WORLD_SETTINGS, levels, futureSecret: SECRET } as typeof DEFAULT_WORLD_SETTINGS);
    expect(settings).toEqual({ ...DEFAULT_WORLD_SETTINGS, levels: [{ id: "level-1", name: "Поверх 1", fromMm: 0, toMm: 3000 }, { id: "level-2", name: "Поверх 2", fromMm: 3000, toMm: 6000 }] });
  });
});

describe("картинка мапи на землі", () => {
  const underlay = { size: [30_000, 20_000] as [number, number], center: [0, 0] as [number, number], y: 0 };
  const showTo = (shownTo: "all" | "gm" | "none") =>
    projectWorldForPlayer({ settings: { ...DEFAULT_WORLD_SETTINGS, underlay: { ...underlay, shownTo } }, nodes: [] }, EMPTY_RUNTIME).document.settings;

  it("гравець отримує її, лише коли майстер показав її всім", () => {
    expect(showTo("all").underlay).toEqual({ ...underlay, shownTo: "all" });
    expect(showTo("gm")).not.toHaveProperty("underlay");
    expect(showTo("none")).not.toHaveProperty("underlay");
  });
});
