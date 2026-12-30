import { existsSync, readdirSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BufferAttribute, BufferGeometry, MathUtils, Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Cage, CageLinks } from "@/components/games/world3d/hero/cage";
import { keepBelowHelmet } from "@/components/games/world3d/hero/card-hair";
import { COLLAR_TOP, layStrands, measureCloth, measureLid, pressStrands, tuckStrands } from "@/components/games/world3d/hero/lay-hair";
import { listGearModels } from "@/components/games/world3d/hero/tailored-carry";
import { buildWear, cinchWaist, tuckLegs, type WearPack } from "@/components/games/world3d/hero/tailored-parts";
import { openHeroPack } from "@/components/games/world3d/hero/hero-pack";
import { HERO_ITEMS } from "@/rules/world3d/heroes/items";
import { OUTFITS } from "@/rules/world3d/heroes/wardrobe";
import { finishSteps } from "@/rules/world3d/movement/steps";

const AXIS_BACK = 0.012;
const findFar = (spots: Float32Array) => Math.hypot(spots[0], spots[2] + AXIS_BACK);

/// Труба довкола шиї: комір заданого радіуса.
function buildCollar(radius: number, top = 0.64, bottom = 0.5) {
  const spots: number[] = [];
  const index: number[] = [];
  for (let at = 0; at < 48; at += 1) {
    const angle = (at / 48) * Math.PI * 2;
    for (const y of [top, bottom]) spots.push(Math.sin(angle) * radius, y, Math.cos(angle) * radius - AXIS_BACK);
    const [a, b] = [at * 2, ((at + 1) % 48) * 2];
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(Float32Array.from(spots), 3)).setIndex(index);
}

describe("посадка волосся й одягу", () => {
  const reach = finishSteps(measureCloth(buildCollar(0.09), new Matrix4()));

  it("пасмо спереду й ззаду виходить з-під коміра", () => {
    for (const side of [1, -1]) {
      const strand = Float32Array.from([0, 0.56, side * 0.07 - AXIS_BACK, 0]);
      layStrands(strand, reach);
      expect(findFar(strand)).toBeGreaterThan(0.09);
      expect(Math.sign(strand[2] + AXIS_BACK)).toBe(side);
    }
  });

  it("пасма вище коміра, далеко зовні й над плечем лишаються на місці", () => {
    for (const spot of [[0, 0.75, 0.05], [0, 0.56, 0.2], [0.07, 0.56, -AXIS_BACK]]) {
      const strand = Float32Array.from([...spot, 0]);
      layStrands(strand, reach);
      [0, 1, 2].forEach((axis) => expect(strand[axis]).toBeCloseTo(spot[axis], 4));
    }
  });

  it("широка картка глибоко під стійким коміром ззаду теж лягає поверх, а спереду ні", () => {
    const lay = (side: number, backReach?: number) => {
      const strand = Float32Array.from([0, 0.56, side * 0.02 - AXIS_BACK, 0]);
      layStrands(strand, reach, backReach);
      return findFar(strand);
    };
    expect(lay(-1, 0.05)).toBeGreaterThan(0.09);
    expect(lay(-1)).toBeLessThan(0.05);
    expect(lay(1, 0.05)).toBeLessThan(0.05);
  });

  it("картка виходить назовні вище краю стійкого коміра, а не крізь нього", () => {
    const lay = (y: number, top?: number) => {
      const strand = Float32Array.from([0, y, -0.06 - AXIS_BACK, 0]);
      layStrands(strand, finishSteps(measureCloth(buildCollar(0.09, 0.72), new Matrix4(), top)), 0.05);
      return findFar(strand);
    };
    expect(lay(0.725, COLLAR_TOP)).toBeGreaterThan(0.09);
    expect(lay(0.735, COLLAR_TOP)).toBeGreaterThan(0.09);
    expect(lay(0.725)).toBeCloseTo(0.06, 5);
    expect(lay(0.76, COLLAR_TOP)).toBeCloseTo(0.06, 5);
  });

  it("капелюх притискає лише те, що під ним", () => {
    const press = { center: [0, 0.8, 0], radii: [0.1, 0.1, 0.1], above: 0.8 };
    const strands = Float32Array.from([0, 0.85, 0.3, 0, 0, 0.7, 0.3, 0]);
    pressStrands(strands, press);
    expect(Math.hypot(strands[1] - 0.8, strands[2])).toBeCloseTo(0.1, 4);
    expect([...strands.slice(4, 7)]).toEqual([0, expect.closeTo(0.7, 5), expect.closeTo(0.3, 5)]);
  });

  it("під убором волосся ховається в голову, попереду лишається, а під краєм розходиться", () => {
    const strap = Array.from({ length: 25 * 72 }, (_, at) => [Math.sin(at) * 0.09, 0.6 + Math.floor(at / 72) * 0.01, Math.cos(at) * 0.09 + 0.02]).flat();
    const lid = measureLid(Float32Array.from([...strap, 0, 0.9, 0.02]))!;
    const tuck = (y: number, far: number, side = -1) => {
      const strand = Float32Array.from([0, y, 0.02 + far * side, 0]);
      tuckStrands(strand, lid);
      return (strand[2] - 0.02) * side;
    };
    expect(tuck(0.7, 0.14)).toBeLessThan(0.03);
    expect(tuck(0.7, 0.14, 1)).toBeCloseTo(0.084, 2);
    expect(tuck(0.7, 0.05, 1)).toBeCloseTo(0.05, 4);
    expect(tuck(0.58, 0.14)).toBeGreaterThan(0.1);
    expect(tuck(0.5, 0.14)).toBeCloseTo(0.14, 5);
    expect(measureLid(Float32Array.from(strap))).toBeNull();
  });

  it("де низ убору заправлений у комір, пасмо лягає поверх коміра", () => {
    const hood = Array.from({ length: 30 * 72 }, (_, at) => [Math.sin(at) * 0.09, 0.62 + Math.floor(at / 72) * 0.01, Math.cos(at) * 0.09 + 0.02]).flat();
    const lid = measureLid(Float32Array.from([...hood, 0, 0.9, 0.02]))!;
    const reach = finishSteps(measureCloth(buildCollar(0.09, 0.65), new Matrix4()));
    const lay = (y: number) => {
      const strand = Float32Array.from([0, y, -0.08 - AXIS_BACK, 0]);
      layStrands(strand, reach);
      tuckStrands(strand, lid, reach);
      return strand;
    };
    expect(findFar(lay(0.63))).toBeGreaterThan(0.09);
    expect(findFar(lay(0.55))).toBeGreaterThan(0.09);
    expect(0.02 - lay(0.67)[2]).toBeLessThan(0.084);
  });

  it("без місця під шоломом малюються лише трикутники нижче краю й не спереду", () => {
    const spots = Float32Array.from([0, 0.65, -0.05, 0, 0, 0.6, -0.05, 0, 0.01, 0.6, -0.05, 0, 0, 0.8, -0.05, 0, 0, 0.6, 0.08, 0]);
    expect([...keepBelowHelmet([0, 1, 2, 0, 1, 3, 0, 1, 4], spots)]).toEqual([0, 1, 2]);
  });

  it("штани тоншають лише під подолом", () => {
    const spots = Float32Array.from([0.22, 0.85, 0, 0.22, 0.6, 0, -0.22, 0.85, 0]);
    tuckLegs(spots, 0.7);
    expect(spots[0]).toBeLessThan(0.2);
    expect(spots[3]).toBeCloseTo(0.22, 5);
    expect(spots[6]).toBeCloseTo(-spots[0], 5);
  });

  it("стан вужчає, а поділ, груди й рукави лишаються на місці", () => {
    const [waist, hem, chest, sleeve] = [[0.16, 1.12, 0.12], [0.16, 0.9, 0.12], [0.16, 1.36, 0.12], [0.3, 1.12, 0.12]];
    const spots = Float32Array.from([waist, hem, chest, sleeve].flat());
    cinchWaist(spots, 0.13);
    expect(spots[0]).toBeCloseTo(0.16 * 0.87, 5);
    expect(spots[2]).toBeLessThan(0.12);
    expect(spots.slice(3)).toEqual(Float32Array.from([hem, chest, sleeve].flat()));
  });

  it("клітка рухає річ разом із тілом поруч", () => {
    const body = Float32Array.from(Array.from({ length: 200 }, (_, at) => [(at % 10) * 0.02, Math.floor(at / 10) * 0.02, 0]).flat());
    const links = new CageLinks(body, 200, 0.03, 0.035, 0.02);
    const cloth = Float32Array.from([0.1, 0.2, 0.02]);
    expect([...new Cage(links, body).push(cloth.slice())]).toEqual([...cloth].map((value) => expect.closeTo(value, 5)));
    const [x, y, z] = new Cage(links, body.map((value, at) => (at % 3 === 2 ? value + 0.05 : value))).push(cloth.slice());
    expect([x, y, z]).toEqual([expect.closeTo(0.1, 5), expect.closeTo(0.2, 5), expect.closeTo(0.07, 5)]);
  });

  it.each([3, 4])("порціями клітка зсуває всі точки так само, як за раз; чисел на точку: %i", (width) => {
    const body = Float32Array.from({ length: 600 }, (_, at) => Math.sin(at) * 0.1);
    const cage = () => new Cage(new CageLinks(body, 200, 0.03, 0.035, 0.02), body.map((value, at) => value * (1 + (at % 7) / 10)));
    const spots = Float32Array.from({ length: 101 * width }, (_, at) => Math.cos(at * 1.7) * 0.1);
    const moved = spots.slice();
    finishSteps(cage().pushSteps(moved, width));
    expect(moved).not.toEqual(spots);
    expect(moved).toEqual(cage().push(spots.slice(), width));
  });
});

describe("речі героя", () => {
  it("кожна річ має моделі разом із піхвами й сагайдаком на всіх рівнях", () => {
    const models = HERO_ITEMS.flatMap((main) => listGearModels({ main, off: null }));
    expect(models).toEqual(expect.arrayContaining(["greatsword-sheath", "quiver", "scabbard"]));
    expect(models.flatMap((name) => [0, 1, 2, 3].map((level) => `public/world3d/figures/props/${name}-${level}.bin`)).filter((file) => !existsSync(file))).toEqual([]);
  });
});

const readFigurePack = (file: string) => {
  const bytes = gunzipSync(readFileSync(`public/world3d/figures/${file}.bin`));
  return openHeroPack<{ offsetStep: number }>(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
};
const readWear = (name: string, level: number) => readFigurePack(`wear/${name}-${level}`) as unknown as WearPack;

/// Комплект на незміненому тілі: видно лише те, що робить сама посадка.
function fitWear(packs: readonly WearPack[], feminine: number): Float32Array {
  const body = { *pushSteps() {} } as unknown as Cage;
  const steps = buildWear({ bones: [] } as never, packs, { body, head: null, feminine }, new Matrix4());
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value.getAttribute("position").array as Float32Array;
}

const countShifts = (one: Float32Array, other: Float32Array) => one.reduce((sum, value, at) => sum + Number(value !== other[at]), 0);

describe.each([0, 1, 2, 3])("жіночий стан на рівні %i", (level) => {
  const gi = [readWear("monk-gi", level), readWear("bard-trousers", level)];
  const plain = gi.map((pack) => ({ ...pack, waist: undefined }));

  it("гі вужчає на жінці, а чоловікові сидить точно як раніше", () => {
    expect(gi[0].waist).toBe(0.13);
    expect(countShifts(fitWear(gi, 0), fitWear(plain, 0))).toBe(0);
    expect(countShifts(fitWear(plain, 1), fitWear(plain, 0))).toBe(0);
    const [woman, man] = [fitWear(gi, 1), fitWear(gi, 0)];
    const moved = Array.from(man).flatMap((value, at) => (at % 3 === 0 && Math.abs(woman[at] - value) > 0.01 ? [man[at + 1]] : []));
    expect(moved.length).toBeGreaterThan(20);
    expect(Math.min(...moved)).toBeGreaterThan(0.98);
    expect(Math.max(...moved)).toBeLessThan(1.34);
  });

  it("річ без цього поля сидить на жінці без змін", () => {
    const jerkin = [readWear("ranger-jerkin", level), gi[1]];
    expect(countShifts(fitWear(jerkin, 1), fitWear(jerkin, 0))).toBe(0);
  });
});

const countTriangles = (file: string) => readFigurePack(file).read("index").length / 3;

const CELL = 0.012;
const BAND = 0.05;
const SIDE = 1024;
const findCell = (x: number, y: number, z: number) => ((Math.floor(x) + SIDE / 2) * SIDE + Math.floor(y) + SIDE / 2) * SIDE + Math.floor(z) + SIDE / 2;

function fillCells(file: string): Set<number> {
  const pack = readFigurePack(file);
  const index = pack.read("index");
  const spots = Float64Array.from(pack.read("rests"), (value) => (value * pack.offsetStep) / CELL);
  const cells = new Set<number>();
  for (let face = 0; face < index.length; face += 3) {
    const [i, j, k] = [index[face] * 3, index[face + 1] * 3, index[face + 2] * 3];
    const findLength = (from: number, to: number) => Math.hypot(spots[from] - spots[to], spots[from + 1] - spots[to + 1], spots[from + 2] - spots[to + 2]);
    const steps = Math.max(1, Math.ceil(Math.max(findLength(i, j), findLength(j, k), findLength(k, i)) * 2));
    for (let a = 0; a <= steps; a += 1) {
      for (let b = 0; b <= steps - a; b += 1) {
        const c = steps - a - b;
        const mix = (axis: number) => (spots[i + axis] * a + spots[j + axis] * b + spots[k + axis] * c) / steps;
        cells.add(findCell(mix(0), mix(1), mix(2)));
      }
    }
  }
  return cells;
}

const NEAR = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => (x * SIDE + y) * SIDE + z)));

function findWorstBand(whole: Set<number>, light: Set<number>): number {
  const bands = new Map<number, { kept: number; all: number }>();
  for (const cell of whole) {
    const y = (Math.floor(cell / SIDE) % SIDE) - SIDE / 2;
    const key = Math.floor((y * CELL) / BAND);
    const band = bands.get(key) ?? { kept: 0, all: 0 };
    band.all += 1;
    if (NEAR.some((step) => light.has(cell + step))) band.kept += 1;
    bands.set(key, band);
  }
  return Math.min(...[...bands.values()].filter(({ all }) => all > whole.size * 0.03).map(({ kept, all }) => kept / all));
}

const GARMENTS = readdirSync("public/world3d/figures/wear").flatMap((file) => (file.endsWith("-0.bin") ? [file.slice(0, -6)] : []));

it("перевіряються всі речі", () => expect(GARMENTS.length).toBeGreaterThan(20));

/// Грива — десятки шарів пасом один над одним: зблизька лишаються всі, здалеку вистачає верхнього, силует той самий.
const LAYERED = ["leonin-head", "cat-tail-plume", "dragon-crest-mane"];

it.each(GARMENTS)("полегшений одяг %s не втрачає халяв, рукавів чи інших смуг", (part) => {
  const whole = fillCells(`wear/${part}-0`);
  for (const level of LAYERED.includes(part) ? [1] : [1, 2]) expect(findWorstBand(whole, fillCells(`wear/${part}-${level}`)), `рівень ${level}`).toBeGreaterThanOrEqual(0.8);
}, 60_000);

it.each(Object.entries(OUTFITS))("комплект %s разом із головою вкладається в запас трикутників", (_name, { parts }) => {
  // Латний комір закритий ізсередини: +0,6 мс на кадр, зате без чорних дір біля шиї.
  for (const [detail, limit] of [[1, 57_000], [2, 20_500], [3, 7_500]] as const) {
    const worn = Object.values(parts).filter((part) => part && existsSync(`public/world3d/figures/wear/${part}-${detail}.bin`));
    const total = [...worn.map((part) => `wear/${part}-${detail}`), `head/human-${detail}`].reduce((sum, file) => sum + countTriangles(file), 0);
    expect(worn.length).toBeGreaterThan(2);
    expect(total).toBeLessThan(limit);
  }
});

const PROPS = readdirSync("public/world3d/figures/props").flatMap((file) => (file.endsWith("-0.bin") ? [file.slice(0, -6)] : []));

/// Середня освітленість заглибин, зважена площею поверхні.
function measureShade(file: string, field: "rests" | "spots"): number {
  const pack = readFigurePack(file);
  const [index, spots, shades] = [pack.read("index"), pack.read(field), pack.read("shades")];
  let [light, whole] = [0, 0];
  for (let face = 0; face < index.length; face += 3) {
    const corners = [index[face], index[face + 1], index[face + 2]];
    const [a, b, c] = corners.map((corner) => [0, 1, 2].map((axis) => spots[corner * 3 + axis]));
    const [u, v] = [b, c].map((spot) => spot.map((value, axis) => value - a[axis]));
    const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    light += (area * corners.reduce((sum, corner) => sum + shades[corner * 2], 0)) / 3;
    whole += area;
  }
  return light / whole / 255;
}

it.each([...GARMENTS.map((name) => [`wear/${name}`, "rests"] as const), ...PROPS.map((name) => [`props/${name}`, "spots"] as const)])("%s здалеку не темніша, ніж зблизька", (file, field) => {
  const near = measureShade(`${file}-0`, field);
  for (const level of [1, 2, 3]) expect(measureShade(`${file}-${level}`, field), `рівень ${level}`).toBeGreaterThan(near - 0.08);
}, 60_000);

it.each([0, 1, 2, 3])("підкладка плаща на рівні %i повторює верх, тож не просвічує крізь нього", (level) => {
  const [TOP, LINING] = [5, 6];
  const pack = readFigurePack(`wear/bard-cloak-${level}`);
  const [index, spots, kinds] = [pack.read("index"), pack.read("rests"), pack.read("kinds")];
  const listFaces = (kind: number) => Array.from({ length: index.length / 3 }, (_, face) => [0, 1, 2].map((corner) => index[face * 3 + corner]))
    .filter((corners) => corners.every((corner) => kinds[corner] === kind))
    .map((corners) => corners.map((corner) => spots.subarray(corner * 3, corner * 3 + 3).join()).sort().join("|"));
  const top = new Set(listFaces(TOP));
  const lining = listFaces(LINING);
  expect(lining.length).toBeGreaterThan(100);
  expect(lining.filter((face) => !top.has(face)).length / lining.length).toBeLessThan(0.02);
});

/// Найбільший кут між сусідніми гранями чола: вище западин очей, спереду голови.
function findSharpestBrow(level: number) {
  const pack = readFigurePack(`head/human-${level}`) as ReturnType<typeof readFigurePack> & { restStep: number };
  const [rests, corners, index] = [pack.read("rests"), pack.read("corners"), pack.read("index")];
  const normals = new Map<string, Vector3>();
  let sharpest = 0;
  for (let at = 0; at < index.length; at += 3) {
    const points = [...index.subarray(at, at + 3)].map((corner) => corners[corner]);
    const [a, b, c] = points.map((point) => new Vector3().fromArray(rests, point * 3).multiplyScalar(pack.restStep));
    if ((a.y + b.y + c.y) / 3 < 0.785 || (a.z + b.z + c.z) / 3 < 0.1) continue;
    const normal = b.sub(a).cross(c.sub(a)).normalize();
    points.forEach((point, side) => {
      const edge = [point, points[(side + 1) % 3]].sort((one, other) => one - other).join();
      sharpest = Math.max(sharpest, normals.get(edge)?.angleTo(normal) ?? 0);
      normals.set(edge, normal);
    });
  }
  return MathUtils.radToDeg(sharpest);
}

it("проріджене чоло лишається гладким: без зламу біля хвоста брови", () => {
  expect(findSharpestBrow(1)).toBeLessThan(45);
});
