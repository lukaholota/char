import { DataUtils } from "three";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BALL_EDGE, CONE_FRONT, JET_FRONT, PALM_NARROW, PALM_PULL, PILLAR_EDGE, SCORCH_COVER, SEE_THROUGH, SOFT, VEIL_SHARE, ZONE_TEAR } from "@/components/games/world3d/effects/cloud-edge";
import { paintEffectNoise } from "@/components/games/world3d/effects/effect-noise";
import { EffectClock } from "@/components/games/world3d/effects/effect-clock";
import { EffectFlash } from "@/components/games/world3d/effects/effect-flash";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { createFieldUniforms, findFieldReach, FLOOR_LIFT, ReachMap } from "@/components/games/world3d/spell-field";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { SpellVolume } from "@/rules/world3d/volumes";

const FOOT = 0.3048;
const DIRECTIONS = 1500;
const { data, width } = paintEffectNoise().image as unknown as { data: Uint8Array; width: number };

const smoothstep = (from: number, to: number, value: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};
const mix = (from: number, to: number, share: number) => from + (to - from) * share;

/// Рядок шейдера рахує сам JavaScript: окремої копії формули в тесті немає.
function readShader(source: string, names: string[]) {
  const run = new Function("min", "max", "pow", "smoothstep", "mix", ...names, `return ${source};`) as (...values: unknown[]) => number;
  return (...values: number[]) => run(Math.min, Math.max, Math.pow, smoothstep, mix, ...values);
}

function readNoise(at: number[], channel: 0 | 1) {
  const cells = at.map((value) => value * width - 0.5);
  let sum = 0;
  for (let corner = 0; corner < 8; corner += 1) {
    const lots = cells.map((value, axis) => {
      const upper = (corner >> axis) & 1;
      const share = value - Math.floor(value);
      return { cell: (((Math.floor(value) + upper) % width) + width) % width, weight: upper ? share : 1 - share };
    });
    sum += lots[0].weight * lots[1].weight * lots[2].weight * data[((lots[2].cell * width + lots[1].cell) * width + lots[0].cell) * 2 + channel];
  }
  return sum / 255;
}

const listWays = () => Array.from({ length: DIRECTIONS }, (_, index) => {
  const height = 1 - (2 * (index + 0.5)) / DIRECTIONS;
  const turn = index * 2.399963;
  const wide = Math.sqrt(1 - height * height);
  return [Math.cos(turn) * wide, height, Math.sin(turn) * wide];
});
const scale = (way: number[], by: number) => way.map((value) => value * by);
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/// Половина густини — видимий край; далі око бачить уже лише марево.
function findHalf(readDensity: (off: number) => number, inside = 0.7) {
  const full = readDensity(inside);
  for (let off = 1.2; off > 0; off -= 0.002) if (readDensity(off) >= full / 2) return off;
  return 0;
}

const findBallEdge = readShader(BALL_EDGE, ["lobe", "horn", "tongue", "age"]);
const findTear = readShader(ZONE_TEAR, ["tear"]);
const listBallEdges = (age: number) => listWays().map((way) => findBallEdge(readNoise(scale(way, 0.36), 0), readNoise(scale(way, 0.95), 1), readNoise(scale(way, 2.7), 0), age) - SOFT.ball / 2);

describe("видимий край ефекту стоїть на межі зони шкоди", () => {
  it.each([0.25, 0.5, 1.2])("куля вогню, інею й туману за %s с", (age) => {
    const edges = listBallEdges(age);
    expect(average(edges)).toBeGreaterThanOrEqual(0.95);
    expect(Math.max(...edges)).toBeLessThanOrEqual(1.06);
  });

  it("язики рвуться довкола краю, а не лягають рівним колом", () => {
    const edges = listBallEdges(0.5);
    const share = (isRight: (edge: number) => boolean) => edges.filter(isRight).length / edges.length;
    expect(share((edge) => edge > 1)).toBeGreaterThan(0.2);
    expect(share((edge) => edge < 0.94)).toBeGreaterThan(0.1);
    expect(share((edge) => edge < 0.8)).toBeLessThan(0.01);
  });

  /// Конус на середині довжини, лінія, куб і циліндр: край рахує та сама хвиля вздовж їхньої ширини.
  it.each([["конус", 2.29 * 0.45 * 2], ["лінія", 0.76], ["куб", 2.29], ["циліндр", 3.05]])("%s завширшки %s м від осі", (_, wide) => {
    const edges = listWays().map((way) => findHalf((off) => smoothstep(0, SOFT.zone * wide + 0.02, (1 - off + findTear(readNoise(way, 0))) * wide)));
    expect(average(edges)).toBeGreaterThanOrEqual(0.95);
    expect(Math.max(...edges)).toBeLessThanOrEqual(1.08);
  });

  it.each<[string, string, SpellVolume["shape"]]>([["струмінь", JET_FRONT, "line"], ["вогняний конус", JET_FRONT, "cone"], ["морозний конус", CONE_FRONT, "cone"]])("%s доходить до далекого кінця", (_, source, shape) => {
    const findFront = readShader(source, ["streak"]);
    const volume = { shape, sizeFeet: 60, widthFeet: 5, origin: [0, 0, 0], direction: [1000, 0, 0] } as unknown as SpellVolume;
    const reach = findFieldReach(volume) / (60 * FOOT);
    expect(average(listWays().map((way) => Math.min(1, findFront(readNoise(scale(way, 1.6), 1)) * reach)))).toBeGreaterThanOrEqual(0.95);
  });

  it("стовп світла", () => {
    const findPillar = readShader(PILLAR_EDGE, ["fine", "off"]);
    expect(average(listWays().map((way) => findHalf((off) => findPillar(readNoise(way, 1), off))))).toBeGreaterThanOrEqual(0.95);
  });

  it("обпалений слід доходить туди ж", () => {
    const findScorch = readShader(SCORCH_COVER, ["off", "tear"]);
    const edges = listWays().map((way) => findHalf((off) => findScorch(off, readNoise(scale(way, 3), 0) * 0.6 + readNoise(scale(way, 5), 1) * 0.4)));
    expect(average(edges)).toBeGreaterThanOrEqual(0.95);
    expect(Math.max(...edges)).toBeLessThanOrEqual(1.06);
  });

  /// Полумʼя з долоні: біля пальців воно вужче за кисть, далі лише ширшає й за півтора метра вже точно заповнює зону.
  it("конус починається від пальців і розширюється до межі", () => {
    const [findPull, findNarrow] = [readShader(PALM_PULL, ["past"]), readShader(PALM_NARROW, ["pull"])];
    const PALM = 0.7;
    const widths = Array.from({ length: 20 }, (_, step) => ((PALM + step * 0.1) * 0.5) / findNarrow(findPull(step * 0.1)));
    expect(widths[0]).toBeLessThan(0.12);
    widths.slice(1).forEach((width, index) => expect(width).toBeGreaterThan(widths[index]));
    expect(findPull(1.6)).toBe(0);
    expect(widths[16]).toBeCloseTo((PALM + 1.6) * 0.5);
  });
});

describe("хмара, крізь яку за правилами видно", () => {
  const findShare = readShader(VEIL_SHARE, ["held", "most"]);
  const veils = Array.from({ length: 101 }, (_, step) => (step / 100) * findShare(step / 100, SEE_THROUGH));

  it("не густіша за межу, тонка майже не змінюється, а далі від краю не світлішає", () => {
    expect(SEE_THROUGH).toBeLessThanOrEqual(0.5);
    expect(Math.max(...veils)).toBeCloseTo(SEE_THROUGH);
    expect(veils[20]).toBeGreaterThan(0.175);
    veils.slice(1).forEach((veil, index) => expect(veil).toBeGreaterThanOrEqual(veils[index]));
  });

  it("без межі лишається якою була", () => {
    expect([0, 0.5, 1].map((held) => findShare(held, 1))).toEqual([1, 1, 1]);
  });
});

/// Те саме, що читає відеокарта: сусідні комірки карти змішані.
function readMap({ texture }: ReachMap, [x, y, z]: number[], channel: 0 | 1 = 0) {
  const { data: cells, width: columns, height: rows } = texture.image as unknown as { data: Uint16Array; width: number; height: number };
  const column = (Math.atan2(z, x) / (Math.PI * 2) + 0.5) * columns - 0.5;
  const row = (Math.acos(y / Math.hypot(x, y, z)) / Math.PI) * rows - 0.5;
  const read = (atColumn: number, atRow: number) => DataUtils.fromHalfFloat(cells[(Math.min(rows - 1, Math.max(0, atRow)) * columns + ((atColumn % columns) + columns) % columns) * 2 + channel]);
  const [left, top] = [Math.floor(column), Math.floor(row)];
  return mix(mix(read(left, top), read(left + 1, top), column - left), mix(read(left, top + 1), read(left + 1, top + 1), column - left), row - top);
}

const slab = (at: WorldNode["at"], size: [number, number, number]): WorldNode => ({ id: at.join(), kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
const FLOOR = slab([0, 0, 0], [60_000, 300, 60_000]);
const FIREBALL_FEET = 20;
const findLift = readShader(FLOOR_LIFT, ["far"]);

describe("хмара над водою", () => {
  const RIVER: WorldNode = { id: "river", kind: "water", style: "river", at: [0, 2000, 0], yaw: 0, size: [60_000, 2000, 60_000] };
  const listReaches = (nodes: WorldNode[], height: number, slope: number, [columns, rows] = [96, 48]) => {
    const map = new ReachMap(columns, rows);
    map.measure(buildWorldSpace(nodes), { shape: "sphere", origin: [0, height, 0], sizeFeet: FIREBALL_FEET });
    const way = [Math.cos(slope), Math.sin(slope), 0];
    return [readMap(map, way, 0), readMap(map, way, 1)];
  };

  it.each([[96, 48], [64, 32]])("лягає на поверхню, а слід дістає до дна (карта %s×%s)", (...size) => {
    const [ground, cloud] = listReaches([FLOOR, RIVER], 3000, -Math.PI / 2, size);
    expect(ground).toBeCloseTo(3, 1);
    expect(cloud).toBeCloseTo(1, 1);
    const [, slanted] = listReaches([FLOOR, RIVER], 3000, -Math.PI / 6, size);
    expect(Math.abs(slanted / 2 - 1)).toBeLessThan(0.03);
  });

  it("угору, над сушею й з-під води сягає так само, як слід", () => {
    for (const [nodes, height, slope] of [[[FLOOR, RIVER], 3000, 0.6], [[FLOOR], 3000, -1], [[FLOOR, RIVER], 1500, -1]] as const) {
      const [ground, cloud] = listReaches([...nodes], height, slope);
      expect(cloud).toBe(ground);
    }
  });

  it("обмежує лише хмару, малий спалах без карти нічого не заступає", () => {
    expect(readFileSync("src/components/games/world3d/effects/effect-clouds.ts", "utf8")).toContain("readReaches(uReach,out3).g");
    const flash = new EffectFlash(createFieldUniforms() as unknown as SharedUniforms, new EffectClock());
    expect([...(flash.openReach.image.data as Float32Array)]).toEqual([99, 99]);
  });
});

describe("кіптява на рівній підлозі", () => {
  function listScorchEdges(nodes: WorldNode[], heightMm: number, sizeFeet: number, map: ReachMap) {
    const space = buildWorldSpace(nodes);
    const floor = space.findSurfaceNear([0, 0, 0])!.y;
    map.measure(space, { shape: "sphere", origin: [0, floor + heightMm, 0], sizeFeet });
    const size = sizeFeet * FOOT;
    const findScorch = readShader(SCORCH_COVER, ["off", "tear"]);
    return Array.from({ length: 180 }, (_, degree) => {
      const turn = (degree * 2 * Math.PI) / 180;
      return findHalf((off) => {
        const offset = [Math.cos(turn) * off * size, -heightMm / 1000, Math.sin(turn) * off * size];
        const far = Math.hypot(...offset);
        const reach = Math.max(readMap(map, offset), readMap(map, [offset[0], offset[1] + findLift(far), offset[2]]));
        return findScorch(far / size, readNoise(scale(offset, 0.31), 0) * 0.6 + readNoise(scale(offset, 1.13), 1) * 0.4) * smoothstep(-0.6, 0, reach - far);
      }, 0.3);
    });
  }

  it.each([20, 50, 100, 200, 1200].flatMap((height) => [{ height, feet: FIREBALL_FEET }, { height, feet: 60 }]))("осередок за $height мм від каменю, радіус $feet футів: слід сягає ≥95 % зони, а край рваний", ({ height, feet }) => {
    for (const map of [new ReachMap(), new ReachMap(64, 32)]) {
      const reach = Math.sqrt(1 - (height / 1000 / (feet * FOOT)) ** 2);
      const edges = listScorchEdges([FLOOR], height, feet, map).map((edge) => edge / reach);
      expect(average(edges)).toBeGreaterThanOrEqual(0.95);
      expect(Math.max(...edges)).toBeLessThanOrEqual(1.08);
      expect(Math.min(...edges)).toBeGreaterThan(0.85);
      expect(Math.max(...edges) - Math.min(...edges)).toBeGreaterThan(0.02);
    }
  });

  it("за стіною його немає", () => {
    const wall: WorldNode = { id: "wall", kind: "wall", at: [3000, 0, 0], yaw: 90, size: [10_000, 3000, 300], material: "fieldstone", openings: [] };
    for (const height of [20, 100]) {
      const edges = listScorchEdges([FLOOR, wall], height, FIREBALL_FEET, new ReachMap());
      const behind = [edges[0], edges[5], edges[175]].map((edge) => edge * FIREBALL_FEET * FOOT);
      behind.forEach((edge) => expect(edge).toBeLessThan(3.8));
      expect(edges[90]).toBeGreaterThan(0.9);
    }
  });

  it("слід читає карту саме так", () => {
    expect(readFileSync("src/components/games/world3d/effects/effect-washes.ts", "utf8")).toContain("readSurfaceReach(uReach,o,far)");
  });
});
