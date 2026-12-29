import { describe, expect, it } from "vitest";
import { OBJECT_LIBRARY_CATEGORIES } from "@/lib/refs/object-library";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildObjects } from "@/rules/world3d/flat-scene/build-objects";
import { findPictureHeight, isOpenwork } from "@/rules/world3d/flat-scene/object-heights";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import type { FlatObject, FlatScene } from "@/rules/world3d/flat-scene/scene";
import { EMPTY_RUNTIME, type BlockNode, type LightNode, type PropNode, type WallNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { findPropSize } from "@/rules/world3d/prop-size";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { buildWorldSpace } from "@/rules/world3d/space";
import { createIds } from "../edit/helpers";
import { buildChoice, buildInn, buildLight, buildScene, INN } from "./helpers";
import { listSlugs, placeOwnPicture, placeThing } from "./things";

const CELL = 1524;
const build = (objects: FlatObject[], walls: WallNode[] = [], highest = 3500) => buildObjects(objects, { size: { width: INN.width, depth: INN.depth }, columns: 20, highest, walls }, createIds());
const buildOne = (object: FlatObject) => build([object]).nodes[0];
const convert = (scene: Partial<FlatScene>, hasTorches = false) => convertFlatScene(buildInn(scene), buildChoice("building", { hasTorches }), createIds())!;
const describeLook = (slug: string) => {
  const node = buildOne(placeThing(slug, 0.5, 0.5));
  return node.kind === "prop" ? node.model : node.size[1];
};
const isBlock = (node: { kind: string }): node is BlockNode => node.kind === "block";

describe("вигляд предмета в 3D", () => {
  it.each([
    ["barrel-wood-ashen-wine-a1", "openBarrel"], ["barrel-metal-gray-tar-opaque-a1", "openBarrel"], ["barrel-metal-black-a1", "barrel"], ["treasure-chest-wood-ashen-a1", "chest"], ["table-round-wood-ashen-a1", "roundTable"], ["cart-wood-ashen-a1", "emptyCart"], ["cart-wood-ashen-filled-a1", 1300], ["tree-green-a1", "oak"],
    ["altar-stone-a", "altar"], ["metal-bed-mattress-cloth-black-a1", "bed"], ["bookshelf-wood-ashen-b1", "bookcase"], ["campfire-wood-ashen-lit-a1", "campfire"], ["mushroom-large-black-c1", "mushrooms"],
    ["oil-ball-torch-metal-gray-lit-a1", 150], ["sack-black-open-apples-green-a1", "openSack"], ["sack-black-open-lemon-a1", "openSack"], ["sack-black-open-grain-a1", "grainSack"], ["sack-black-open-coal-a1", "coalSack"], ["sack-black-a1", 650], ["storage-arrangement-a1", 914], ["safe-large-metal-black-a1", "safe"], ["safe-medium-metal-black-b1", "safe"], ["safe-small-metal-black-a1", "safe"], ["safe-large-door-metal-black-a1", 60],
    ["rowboat-wood-ashen-a1", "rowboat"], ["rowboat-upsidedown-wood-ashen-a1", 600], ["table-square-wood-ashen-a1", "table"], ["hunting-trap-metal-gray-a1", 20], ["crate-wood-ashen-vegetables-a1", 914], ["pan-metal-gray-food-a1", 80], ["parcel-pile-a1", 700], ["treasure-pile-copper-a1", 200],
    ["shelf-wood-ashen-filled-a1", 1829], ["fancy-desk-corner-wood-ashen-a1", "desk"], ["alchemy-arrangement-a1", 300],
    ["blood-footprint-a1", 20], ["debris-wood-burnt-a1", 20], ["rug-fringe-rectangle-small-brown-a1", 20], ["grave-hole-dirt-01-hole-a1", 20], ["campfire-ash-a1", 20],
  ])("%s → %s", (slug, look) => expect(describeLook(slug)).toBe(look));

  it("у кожній категорії кожна річ стає вузлом, який світ приймає", () => {
    const flatOnly = OBJECT_LIBRARY_CATEGORIES.flatMap(({ id }) => {
      const plan = build(listSlugs(id).slice(0, 40).map((slug, index) => placeThing(slug, 0.02 + index * 0.024, 0.5)));
      for (const node of plan.nodes) expect(parseWorldNode(node), JSON.stringify(node)).toEqual(node);
      return plan.tally.models + plan.tally.volumes ? [] : [id];
    });
    expect(flatOnly).toEqual(["bones", "webs", "rugs"]);
  });

  it("модель стоїть на місці картинки, повернута як на мапі й завбільшки з неї", () => {
    const [bed, bigger, sideways] = [{}, { widthCells: 3 }, { rotation: 90 }].map((patch) => buildOne(placeThing("metal-bed-mattress-cloth-black-a1", 0.75, 0.5, patch)) as PropNode);
    expect(bed).toMatchObject({ yaw: 180, at: [INN.width / 4, 0, expect.any(Number)] });
    expect(sideways.yaw).toBe(90);
    expect(bigger.scale).toBeGreaterThan(bed.scale * 1.3);
    expect((buildOne(placeThing("weapon-rack-metal-gray-a1", 0.5, 0.5)) as PropNode).yaw).toBe(270);
  });

  it("довга полиця складена з кількох моделей поспіль, а не розтягнута", () => {
    const shelves = build([placeThing("bookshelf-wood-ashen-b1", 0.5, 0.5, { rotation: 90 })]).nodes as PropNode[];
    expect(shelves.map(({ model }) => model)).toEqual(["bookcase", "bookcase"]);
    expect(Math.abs(shelves[0].at[2] - shelves[1].at[2])).toBeGreaterThan(WORLD_PROPS.bookcase.size[0]);
    expect(shelves[0].at[0]).toBe(shelves[1].at[0]);
  });

  it.each([[0, 0, 90], [90, 270, 0]])("кутовий стіл за повороту %i° — два прямі літерою Г шухлядами до внутрішнього кута", (rotation, low, side) => {
    const { nodes, tally } = build([placeThing("fancy-desk-corner-wood-ashen-a1", 0.5, 0.5, { rotation })]);
    const [bottom, right] = nodes as PropNode[];
    expect([bottom.yaw, right.yaw]).toEqual([low, side]);
    const findFront = ({ yaw }: PropNode) => [-Math.sin((yaw * Math.PI) / 180), -Math.cos((yaw * Math.PI) / 180)];
    for (const [desk, other] of [[bottom, right], [right, bottom]]) {
      const [x, z] = findFront(desk);
      expect((other.at[0] - desk.at[0]) * x + (other.at[2] - desk.at[2]) * z).toBeGreaterThan(300);
    }
    expect(tally).toEqual({ models: 1, volumes: 0, flats: 0 });
  });

  /// Стіна за 0,4 м від краю сейфа, з боку side: 0 — низ картинки, далі проти годинникової згори.
  const standByWall = (slug: string, side: number, rotation = 0, gap = 400) => {
    const alone = buildOne(placeThing(slug, 0.5, 0.5, { rotation })) as PropNode;
    const [x, , z] = findPropSize(alone);
    const reach = (side % 180 ? x : z) / 2 + gap + 100;
    const turn = ((side - rotation) * Math.PI) / 180;
    const wall: WallNode = { id: "wall-1", kind: "wall", at: [Math.round(alone.at[0] + Math.sin(turn) * reach), 0, Math.round(alone.at[2] + Math.cos(turn) * reach)], yaw: (((side - rotation) % 360) + 360) % 360, size: [6000, 3000, 200], material: "stone", openings: [] };
    return (((build([placeThing(slug, 0.5, 0.5, { rotation })], [wall]).nodes[0] as PropNode).yaw - alone.yaw) + 360) % 360;
  };

  it.each([
    ["safe-large-metal-black-a1", 0, 180], ["safe-large-metal-black-a1", 180, 0], ["safe-large-metal-black-a1", 90, 270], ["safe-large-metal-black-a1", 270, 90],
    ["safe-large-metal-black-b1", 0, 180], ["safe-large-metal-black-b1", 180, 0], ["safe-medium-metal-black-b1", 0, 180],
    ["safe-medium-metal-black-a1", 0, 0], ["safe-small-metal-black-a1", 0, 0], ["wardrobe-wood-ashen-a1", 0, 0],
  ])("%s зі стіною з боку %i° повертається на %i°: дверцята дивляться від стіни, коли їх не видно на картинці", (slug, side, turn) => {
    for (const rotation of [0, 90, 215]) expect(standByWall(slug, side, rotation)).toBe(turn);
  });

  it("далека стіна сейфа не повертає", () => expect(standByWall("safe-large-metal-black-a1", 0, 0, 1500)).toBe(0));

  it("кожна висока картинка бібліотеки або наскрізна, або названа суцільною", () => {
    const solid = /bookcase|bookshelf|shelf|cupboard|wardrobe|mantlet|kwalish|maiden|kiln|chimney|wagon/;
    const tall = OBJECT_LIBRARY_CATEGORIES.flatMap(({ id }) => listSlugs(id).filter((slug) => findPictureHeight(id, slug, placeThing(slug, 0, 0).art!.height) >= 1500).map((slug) => ({ id, slug })));
    expect(tall.length).toBeGreaterThan(80);
    expect(tall.filter(({ id, slug }) => isOpenwork(id, slug) === solid.test(slug))).toEqual([]);
  });

  it("крізь шибеницю видно, крізь піч — ні", () => {
    const [gallows, kiln] = ["gallow-wood", "kiln"].map((word) => {
      const slug = OBJECT_LIBRARY_CATEGORIES.flatMap(({ id }) => listSlugs(id)).find((name) => name.startsWith(word))!;
      return buildOne(placeThing(slug, 0.5, 0.5));
    });
    expect([gallows, kiln].map((node) => isBlock(node) && node.isSeeThrough)).toEqual([true, undefined]);
    expect(parseWorldNode(gallows)).not.toBeNull();
  });

  it("кутовий стіл із власною висотою майстра лишається однією картинкою", () => {
    expect(build([placeThing("fancy-desk-corner-wood-ashen-a1", 0.5, 0.5, { heightFeet: 12 })]).nodes.map(({ kind }) => kind)).toEqual(["block"]);
  });

  it("ніс човна дивиться туди ж, що й на картинці", () => {
    expect(buildOne(placeThing("rowboat-wood-ashen-a1", 0.5, 0.5)) as PropNode).toMatchObject({ yaw: 180 });
  });

  it("висота майстра важливіша: далека від моделі лишає його картинку, близька — модель", () => {
    expect(buildOne(placeThing("barrel-wood-ashen-wine-a1", 0.5, 0.5, { heightFeet: 3 })).kind).toBe("prop");
    expect(buildOne(placeThing("barrel-wood-ashen-wine-a1", 0.5, 0.5, { heightFeet: 12 }))).toMatchObject({ kind: "block", size: [expect.any(Number), 3658, expect.any(Number)] });
    expect(buildOne(placeThing("barrel-wood-ashen-wine-a1", 0.5, 0.5, { heightFeet: 0 }))).toMatchObject({ kind: "block", size: [expect.any(Number), 20, expect.any(Number)] });
  });

  it("під низькою стелею картинка її не пробиває", () => {
    const tall = placeThing("shelf-wood-ashen-filled-a1", 0.5, 0.5);
    expect((build([tall], [], 1200).nodes[0] as BlockNode).size[1]).toBe(1200);
  });
});

describe("розмір моделі зі сторін картинки", () => {
  const buildSizes = (slug: string, patch: Partial<FlatObject> = {}) => buildOne(placeThing(slug, 0.5, 0.5, patch)) as PropNode;

  it("меблі тягнуться порізну в межах, кругле — однаково, природне лише росте", () => {
    const cart = buildSizes("cart-wood-ashen-a1");
    expect(cart.stretch?.every((side) => side >= 0.6 && side <= 1.6)).toBe(true);
    const table = buildSizes("table-round-wood-ashen-a1");
    expect(table.stretch?.[0]).toBe(table.stretch?.[1]);
    expect(buildSizes("tree-green-a1")).not.toHaveProperty("stretch");
  });

  it("удвічі ширша картинка дає вдвічі більший слід", () => {
    const [plain, wide] = [1, 2].map((times) => {
      const { widthCells } = placeThing("table-round-wood-ashen-a1", 0.5, 0.5);
      return findPropSize(buildSizes("table-round-wood-ashen-a1", { widthCells: widthCells * times }));
    });
    expect(wide[0] / plain[0]).toBeCloseTo(2, 1);
    expect(wide[2] / plain[2]).toBeCloseTo(2, 1);
  });

  it("річ із надто іншими сторонами лишається картинкою", () => {
    for (const slug of ["anvil-stand-metal-gray-a1", "anvil-metal-gray-b1"]) expect(buildOne(placeThing(slug, 0.5, 0.5)).kind).toBe("block");
  });
});

describe("картинка на блоці", () => {
  it.each([
    ["debris-wood-burnt-a1", "Уламки"], ["funeral-pyre-wood-burnt-a1", "Багаття"], ["firepit-stone-earthy-a1", "Вогнище"], ["campfire-embers-a1", "Вогнище"],
    ["basin-coal-fire-unlit-a1", "Світильник"], ["debris-pile-wood-ashen-a1", "Уламки"], ["safe-large-door-metal-black-a1", "Припаси"],
  ])("%s у списку речей зветься «%s»", (slug, name) => {
    expect(buildOne(placeThing(slug, 0.5, 0.5)).name).toBe(name);
  });

  it("власна картинка майстра пласка, доки він не дав їй висоти, і лишається цілою", () => {
    const flat = buildOne(placeOwnPicture(0.5, 0.5));
    expect(flat).toMatchObject({ kind: "block", shape: "box", picture: "token-images/7/5b0c1d2e-aa", size: [2 * CELL, 20, CELL], at: [0, 0, 0], name: "Фонтан" });
    expect(flat).not.toHaveProperty("pictureFrame");
    expect(buildOne(placeOwnPicture(0.5, 0.5, { heightFeet: 4, heightScale: 2, imageKey: "token-images/7/5b0c1d2e-aa.webm" }))).toMatchObject({ picture: "token-images/7/5b0c1d2e-aa.webm", size: [2 * CELL, 1219, 2 * CELL] });
  });

  it("прозорі поля не займають місця: блок стоїть посередині видимого, хай як його повернуто", () => {
    const art = { category: "gear", slug: "lopsided", widthCells: 2, frame: [0, 500, 500, 250] as [number, number, number, number], height: 300, color: 0x808080 };
    const place = (rotation: number) => buildOne(placeOwnPicture(0.5, 0.5, { imageKey: "library/objects/lopsided", art, aspect: 1, rotation, heightFeet: 1 })) as BlockNode;
    expect(place(0)).toMatchObject({ at: [-CELL / 2, 0, CELL / 4], yaw: 0, size: [CELL, 305, CELL / 2], pictureFrame: art.frame });
    expect(place(90)).toMatchObject({ at: [-CELL / 4, 0, -CELL / 2], yaw: 270, size: [CELL, 305, CELL / 2] });
  });

  it("пласкі картинки одна на одній лежать шарами в порядку мапи, а поруч — на одній висоті", () => {
    const rug = (x: number) => placeThing("rug-fringe-rectangle-medium-brown-a1", x, 0.5);
    const lows = build([rug(0.3), rug(0.32), rug(0.34), rug(0.8)]).nodes.map(({ at }) => at[1]);
    expect(lows).toEqual([0, 8, 16, 0]);
  });

  it("менша річ стає на стіл, що намальований раніше; більша й рання — ні", () => {
    const table = placeThing("table-round-wood-ashen-a1", 0.5, 0.5);
    const pan = placeThing("pan-metal-gray-food-a1", 0.5, 0.5);
    const top = (build([table, pan]).nodes[1] as BlockNode).at[1];
    expect(top).toBeGreaterThan(700);
    expect(top).toBeLessThan(1200);
    expect(build([pan, table]).nodes.map(({ at }) => at[1])).toEqual([0, 0]);
    expect(build([placeThing("rug-fringe-rectangle-medium-brown-a1", 0.5, 0.5), table]).nodes[1].at[1]).toBeLessThanOrEqual(20);
    expect(build([placeThing("campfire-wood-ashen-lit-a1", 0.5, 0.5, { widthCells: 3 }), pan]).nodes[1].at[1]).toBe(0);
  });

  it("схований стіл не підпирає видимого, а схованому на ньому — місце", () => {
    const table = placeThing("table-round-wood-ashen-a1", 0.5, 0.5, { isHidden: true });
    const pan = placeThing("pan-metal-gray-food-a1", 0.5, 0.5);
    expect(build([table, pan]).nodes[1].at[1]).toBe(0);
    expect(build([table, { ...pan, isHidden: true }]).nodes[1].at[1]).toBeGreaterThan(700);
    const plan = build([table]);
    expect([plan.findTopAt([0, 0]), plan.isTakenAt([0, 0])]).toEqual([0, true]);
  });

  it("настінний світильник висить, а не лежить", () => expect(buildOne(placeThing("wall-lamp-double-metal-brass-k1", 0.5, 0.5)).at[1]).toBe(1700));
});

describe("колір картинки на моделі", () => {
  const listTints = (slug: string, patch: Partial<FlatObject> = {}) => (build([placeThing(slug, 0.5, 0.5, patch)]).nodes as PropNode[]).map(({ tint }) => tint);
  const listParts = (color = 0) => [color >> 16, (color >> 8) & 255, color & 255];

  it("синій кристал синій, а темна постіль не лишається червоною", () => {
    const [red, green, blue] = listParts(listTints("crystal-blue-cluster-a1")[0]);
    expect(blue).toBeGreaterThan(Math.max(red, green) * 1.5);
    const cloth = listParts(listTints("metal-bed-mattress-cloth-black-a1")[0]);
    expect(Math.max(...cloth)).toBeLessThan(80);
    expect(Math.max(...cloth) - Math.min(...cloth)).toBeLessThan(10);
  });

  it("схожа барва лишає модель як є, темніша теж", () => {
    const { art, ...bed } = placeThing("metal-bed-mattress-cloth-black-a1", 0.5, 0.5);
    for (const color of [0x945450, 0x4a2a28]) expect(buildOne({ ...bed, art: { ...art!, color } })).not.toHaveProperty("tint");
  });

  it("дерево й метал не фарбуються: у моделі немає окремої тканини", () => {
    for (const slug of ["fancy-chair-leather-black-a1", "barrel-metal-black-a1", "cart-wood-ashen-a1", "rowboat-wood-ashen-a1"]) expect(listTints(slug)).toEqual([undefined]);
  });

  it("сіра плита вівтаря не перефарбовує скатертину моделі", () => {
    const altars = listSlugs("altars").filter((slug) => describeLook(slug) === "altar");
    expect(altars.length).toBeGreaterThan(0);
    for (const slug of altars) expect(listTints(slug), slug).toEqual([undefined]);
  });

  it("у відкритій бочці рідина з картинки: вино червоне, смола майже чорна, звичайна вода лишається водою моделі", () => {
    const [wine, tar] = ["barrel-wood-ashen-wine-a1", "barrel-wood-ashen-tar-a1"].map((slug) => listParts(listTints(slug)[0]));
    expect(wine[0]).toBeGreaterThan(Math.max(wine[1], wine[2]) * 3);
    expect(Math.max(...tar)).toBeLessThan(30);
    expect(Math.max(...tar)).toBeGreaterThan(0);
    expect(listTints("barrel-wood-ashen-water-blue-a1")).toEqual([undefined]);
  });

  it("чорне залізо сейфів бібліотеки схоже на модель, а пофарбований сейф бере барву картинки", () => {
    for (const slug of ["safe-large-metal-black-a1", "safe-large-metal-black-b1", "safe-medium-metal-black-a1", "safe-medium-metal-black-b1", "safe-small-metal-black-a1"]) expect(listTints(slug), slug).toEqual([undefined]);
    const { art, ...safe } = placeThing("safe-large-metal-black-a1", 0.5, 0.5);
    const [red, green] = listParts((buildOne({ ...safe, art: { ...art!, color: 0x7a2a20 } }) as PropNode).tint);
    expect(red).toBeGreaterThan(green * 2);
  });

  it("вміст відкритого мішка бере колір картинки, а вугілля має власну чорну барву", () => {
    expect(listTints("sack-black-open-grain-a1")).toEqual([undefined]);
    const soil = listParts(listTints("sack-black-open-soil-a1")[0]);
    expect(soil[0]).toBeGreaterThan(20);
    expect(soil[0]).toBeLessThan(80);
    const lemon = listParts(listTints("sack-black-open-lemon-a1")[0]);
    expect(Math.min(lemon[0], lemon[1])).toBeGreaterThan(lemon[2] * 1.5);
    expect(listTints("sack-black-open-coal-a1")).toEqual([undefined]);
  });

  it("менша річ лягає на рідину в бочці й на настил воза, а не над ними", () => {
    for (const [slug, under] of [["barrel-wood-ashen-water-blue-a1", 860 / 950], ["cart-wood-ashen-a1", 745 / 1200]] as const) {
      const [thing, base] = build([placeThing(slug, 0.5, 0.5), placeThing("treasure-pile-copper-a1", 0.5, 0.5, { widthCells: 0.2 })]).nodes.map((node) => node as PropNode).sort((one, other) => other.at[1] - one.at[1]);
      expect(thing.at[1] / (WORLD_PROPS[base.model].size[1] * base.scale)).toBeCloseTo(under, 1);
    }
  });

  it("повзунки «Вигляду» фарбують і модель: руда постіль зі зсувом на 180° синя", () => {
    const look = { brightness: 100, contrast: 100, hue: 0, opacity: 100 };
    const readBed = (patch: object) => listParts(listTints("metal-bed-mattress-cloth-dirty-a1", { appearance: { ...look, ...patch } })[0]);
    const [plain, blue, dark] = [readBed({}), readBed({ hue: 180 }), readBed({ brightness: 50 })];
    expect(plain[0]).toBeGreaterThan(plain[2]);
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(dark[0]).toBeLessThan(plain[0] * 0.6);
    expect(readBed({ contrast: 0 })).toEqual([147, 147, 147]);
  });
});

describe("предмети у готовому світі", () => {
  it("плани поверхів, інші поверхи й край мапи лишаються на 2D з чесним числом", () => {
    const { leftovers, things, world } = convert({ objects: [
      placeOwnPicture(0.5, 0.5, { imageKey: "games/5/floors/a" }), placeThing("barrel-wood-ashen-wine-a1", 0.4, 0.5, { floor: 2 }), placeThing("barrel-wood-ashen-wine-a1", 0.4, 0.4, { floor: -1 }), placeThing("barrel-wood-ashen-wine-a1", 1.2, 0.5),
      placeThing("barrel-wood-ashen-wine-a1", 0.6, 0.4), placeThing("storage-arrangement-a1", 0.6, 0.6), placeOwnPicture(0.3, 0.4),
    ] });
    expect(things).toEqual({ models: 1, volumes: 1, flats: 1 });
    expect(leftovers.filter((row) => /Предмет|План/.test(row)).map((row) => row.replace(/^.*\((\d+)\)$/, "$1"))).toEqual(["1", "2", "1"]);
    expect(JSON.stringify(world)).not.toContain("games/5");
  });

  it("захований предмет і його вогонь гравець не отримує навіть назвою", () => {
    const { world } = convert({ objects: [
      placeThing("safe-large-metal-black-a1", 0.4, 0.5, { isHidden: true, name: "Таємний сейф" }), placeThing("storage-arrangement-a1", 0.3, 0.5, { isHidden: true, name: "Таємні припаси" }), placeThing("campfire-wood-ashen-lit-a1", 0.6, 0.5, { isHidden: true, name: "Таємне вогнище" }), placeThing("pan-metal-gray-food-a1", 0.5, 0.4),
    ] });
    const secret = world.nodes.filter((node) => "isSecret" in node);
    expect(secret.map(({ kind }) => kind).sort()).toEqual(["block", "light", "prop", "prop"]);
    const shown = JSON.stringify(projectWorldForPlayer(world, EMPTY_RUNTIME));
    for (const { id } of secret) expect(shown).not.toContain(`"${id}"`);
    expect(shown).not.toMatch(/Таємн|safe|storage-arrangement/);
    expect(shown).toContain("pan-metal-gray-food-a1");
  });

  it("крізь пласку пастку проходять, повз сейф — в обхід", () => {
    const walk = (slug: string, widthCells: number) => {
      const { nodes } = convertFlatScene(buildScene({ objects: [placeThing(slug, 0.5, 0.5, { widthCells })] }), buildChoice("outdoors"), createIds())!.world;
      const found = findWorldPath(buildWorldSpace(nodes), { from: [-4000, 0, 0], goal: [4000, 0, 0], body: findActorBody("MEDIUM"), mode: "walk" });
      if (!found.ok) throw new Error(found.reason);
      return found.path.lengthMm;
    };
    expect(walk("hunting-trap-metal-gray-a1", 3)).toBeLessThan(8100);
    expect(walk("safe-large-metal-black-a1", 3)).toBeGreaterThan(8300);
  });

  it("річ у дверях названо майстрові, а килим і річ поруч — ні", () => {
    const inDoor = (slug: string, x = 0.475) => convert({ objects: [placeThing(slug, x, 0.8)] }).todos.filter((row) => /двер/i.test(row) && /Сейф|Килим|бочка/i.test(row));
    expect(inDoor("safe-large-metal-black-a1")).toHaveLength(1);
    expect(inDoor("barrel-wood-ashen-wine-a1")).toHaveLength(1);
    expect(inDoor("rug-fringe-rectangle-medium-brown-a1")).toEqual([]);
    expect(inDoor("safe-large-metal-black-a1", 0.6)).toEqual([]);
  });
});

describe("вогонь намальованих речей", () => {
  const listLamps = (scene: Partial<FlatScene>, hasTorches = false) => convert(scene, hasTorches).world.nodes.filter((node): node is LightNode => node.kind === "light");

  it("запалене на картинці світить, погашене — ні", () => {
    expect(listLamps({ objects: [placeThing("campfire-wood-ashen-lit-a1", 0.5, 0.5)] })).toHaveLength(1);
    expect(listLamps({ objects: [placeThing("oil-ball-torch-metal-gray-lit-a1", 0.5, 0.5)] })).toMatchObject([{ style: "bare", at: [expect.any(Number), 300, expect.any(Number)] }]);
    expect(listLamps({ objects: [placeThing("oil-ball-torch-metal-gray-unlit-a1", 0.5, 0.5), placeThing("campfire-ash-a1", 0.6, 0.5)] })).toEqual([]);
  });

  it("світло майстра на вогнищі стає його полумʼям: одне, з його дальністю, кольором і вимкненим станом", () => {
    const fire = placeThing("campfire-wood-ashen-lit-a1", 0.5, 0.5);
    const [own] = listLamps({ objects: [fire] });
    expect(listLamps({ objects: [fire], lights: [buildLight(0.51, 0.5, { isOn: false })] })).toEqual([{ ...own, id: expect.any(String), reach: 12_192, isOff: true }]);
    expect(listLamps({ objects: [fire], lights: [buildLight(0.51, 0.5, { look: { ...buildLight(0, 0).look, color: "#3366ff" } })] })[0].color).toBe(0x3366ff);
    expect(listLamps({ objects: [fire], lights: [buildLight(0.7, 0.5)] })).toHaveLength(2);
    expect(listLamps({ objects: [{ ...fire, isHidden: true }], lights: [buildLight(0.51, 0.5)] }).map(({ isSecret }) => Boolean(isSecret))).toEqual([false, true]);
  });

  it("разом із лампами майстра вогнів не більш як тридцять, зайві названо", () => {
    const objects = Array.from({ length: 20 }, (_, index) => placeThing("oil-ball-torch-metal-gray-lit-a1", 0.22 + index * 0.028, 0.35));
    const lights = Array.from({ length: 15 }, (_, index) => buildLight(0.22 + index * 0.035, 0.65));
    expect(listLamps({ objects, lights }, true)).toHaveLength(30);
    expect(convert({ objects, lights }).leftovers.some((row) => row.includes("(5)"))).toBe(true);
  });

  it("свічка майстра на столі стоїть на ньому, сяйво над шафою не ховається в ній", () => {
    const candle = buildLight(0.5, 0.5, { brightFeet: 5, dimFeet: 5 });
    const nodes = convert({ objects: [placeThing("table-round-wood-ashen-a1", 0.5, 0.5)], lights: [candle] }).world.nodes;
    const stand = nodes.find((node): node is PropNode => node.kind === "prop" && node.model === "candlestick");
    expect(stand?.at[1]).toBeGreaterThan(700);
    const onHidden = convert({ objects: [placeThing("table-round-wood-ashen-a1", 0.5, 0.5, { isHidden: true })], lights: [candle] }).world.nodes;
    expect(onHidden.find((node) => node.kind === "prop" && node.model !== "roundTable")).toMatchObject({ model: "candelabra", at: [0, 0, 0] });
    const [bare] = listLamps({ objects: [placeOwnPicture(0.5, 0.5, { heightFeet: 8 })], lights: [candle] });
    expect(bare).toMatchObject({ style: "bare", at: [0, 2638, 0] });
  });
});

it("блоки картинок не мають однакових верхів там, де перетинаються", () => {
  const piles = [0.5, 0.52].map((x) => placeThing("storage-arrangement-a1", x, 0.5));
  const [low, high] = build(piles).nodes.filter(isBlock).map(({ at, size }) => at[1] + size[1]);
  expect(high - low).toBe(8);
});
