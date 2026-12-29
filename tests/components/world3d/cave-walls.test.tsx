import { ShaderLib, type WebGLProgramParametersWithUniforms } from "three";
import { describe, expect, it } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { buildCaveWalls, findCaveLedge, listCaveBoxes } from "@/components/games/world3d/draw-cave-walls";
import { buildCliffs } from "@/components/games/world3d/draw-cliffs";
import { layPicture } from "@/components/games/world3d/draw-underlay";
import { findBedLevel, readBed, readLedge } from "@/components/games/world3d/rock-beds";
import { createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import type { CutNode, RoofNode } from "@/rules/world3d/nodes";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";
import { findVaultHeight } from "@/rules/world3d/vault-shape";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

/// Круча вздовж осі x: зліва дно, справа на шість метрів вище.
const terrains = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x) => (x < 0 ? 0 : 6000), findPaint: () => "gravel" });
const vault: RoofNode = { id: "hall", kind: "roof", shape: "vault", at: [0, 0, -8000], yaw: 0, size: [30_000, 9000, 14_000], pitch: 0, material: "stone" };
const ground = readGround(terrains);
const caves = listCaveBoxes([vault]);
const listPoints = (geometry: ReturnType<typeof buildCaveWalls>) => {
  const spots = geometry?.getAttribute("position").array ?? [];
  return Array.from({ length: spots.length / 3 }, (_, at) => [spots[at * 3], spots[at * 3 + 1], spots[at * 3 + 2]] as const);
};
const countTriangles = (geometry: ReturnType<typeof buildCaveWalls>) => (geometry?.index?.count ?? 0) / 3;

describe("печерні стіни", () => {
  it("вкривають кручу лише під склепінням, а просто неба її малюють скелі", () => {
    const walls = listPoints(buildCaveWalls(ground, terrains, caves));
    const cliffs = listPoints(buildCliffs({ ...ground, cuts: [...ground.cuts, ...caves] }, terrains));
    expect(walls.length).toBeGreaterThan(500);
    expect(Math.max(...walls.map(([, , z]) => z))).toBeLessThan(1.5);
    expect(cliffs.filter(([, , z]) => z > 1).length).toBeGreaterThan(100);
    expect(cliffs.filter(([, , z]) => z < -2 && z > -14)).toHaveLength(0);
  });
  it("без склепіння не ростуть, і в прорізі, який вирізав майстер, теж", () => {
    const cut: CutNode = { id: "door", kind: "cut", at: [0, -1000, -8000], yaw: 0, size: [6000, 9000, 4000] };
    const opened = listPoints(buildCaveWalls({ ...ground, cuts: [cut] }, terrains, caves));
    expect(buildCaveWalls(ground, terrains, [])).toBeNull();
    expect(opened.length).toBeGreaterThan(300);
    expect(opened.filter(([, y, z]) => y > 0.5 && y < 6 && z > -9 && z < -7)).toHaveLength(0);
  });
  it("не відходять від скелі, з якою стикаються правила, далі ніж на 0,85 м", () => {
    const { nodes } = buildSaltWorld();
    const salt = readGround(nodes);
    const points = listPoints(buildCaveWalls(salt, salt.terrains, listCaveBoxes(nodes)));
    const around = Array.from({ length: 48 }, (_, at) => (at * Math.PI) / 24).flatMap((turn) => [0, 0.2, 0.4, 0.6, 0.75, 0.87].map((away) => [Math.cos(turn) * away, Math.sin(turn) * away]));
    const strays = points.filter((_, at) => at % 5 === 0).filter(([x, y, z]) => {
      const near = around.map(([dx, dz]) => salt.findHeight(x + dx, z + dz) ?? 0);
      return y > Math.max(...near) + 0.03 || y < Math.min(...near) - 0.03;
    });
    expect(points.length).toBeGreaterThan(5000);
    expect(points.flat().every(Number.isFinite)).toBe(true);
    expect(strays).toHaveLength(0);
  });
  it("скеля над склепінням не звисає крізь стелю в залу", () => {
    const { nodes } = buildSaltWorld();
    const salt = readGround(nodes);
    const vaults = nodes.filter((node): node is RoofNode => node.kind === "roof" && node.shape === "vault");
    const cliffs = listPoints(buildCliffs({ ...salt, cuts: [...salt.cuts, ...listCaveBoxes(nodes)] }));
    const hanging = cliffs.filter(([x, y, z]) => y > (salt.findHeight(x, z) ?? y) + 0.05 && vaults.some((lid) => {
      const [dx, dz] = [x * 1000 - lid.at[0], z * 1000 - lid.at[2]];
      return Math.abs(dx) < lid.size[0] / 2 - 300 && Math.abs(dz) < lid.size[2] / 2 - 300 && y * 1000 < lid.at[1] + findVaultHeight(lid, dx, dz);
    }));
    expect(cliffs.length).toBeGreaterThan(0);
    expect(hanging).toHaveLength(0);
  });
  it("темніші в нішах, ніж на виступах, а біля підлоги тон той самий", () => {
    const walls = buildCaveWalls(ground, terrains, caves);
    const shade = walls!.getAttribute("shade");
    const tones = listPoints(walls).map(([, y], at) => ({ y, tone: shade.getX(at) }));
    const [dark, bright] = [Math.min, Math.max].map((pick) => Math.sqrt(1 + pick(...tones.map(({ tone }) => tone))));
    expect(bright / dark).toBeGreaterThan(1.12);
    expect(bright / dark, "виступ світлою смугою на всю стіну").toBeLessThan(1.25);
    expect(tones.filter(({ y }) => y < 0.03).every(({ tone }) => Math.abs(tone) < 0.05)).toBe(true);
    expect(shade.getW(0)).toBe(1);
  });
  it("у легкому профілі удвічі дешевші", () => {
    expect(countTriangles(buildCaveWalls(ground, terrains, caves, true)) * 2).toBeLessThan(countTriangles(buildCaveWalls(ground, terrains, caves)));
  });
});

describe("пласти породи", () => {
  const levels = Array.from({ length: 4000 }, (_, at) => at * 0.05 - 100);
  it("мають різну товщину: у стіні 0,4–2,3 м, у склепінні 0,15–0,85 м", () => {
    const [walls, vaults] = [readBed, readLedge].map((read) => levels.map((level) => read(level)));
    for (const [beds, least, most] of [[walls, 0.4, 2.31], [vaults, 0.15, 0.86]] as const) {
      const thick = beds.map((bed) => bed.thick);
      expect(Math.min(...thick)).toBeGreaterThanOrEqual(least - 0.01);
      expect(Math.max(...thick)).toBeLessThanOrEqual(most);
      expect(Math.max(...thick) / Math.min(...thick)).toBeGreaterThan(2.5);
      expect(beds.every(({ above, thick: whole }) => above >= -1e-9 && above <= whole + 1e-9)).toBe(true);
    }
  });
  it("ідуть похило й ламаються: рівний шов, довший за два метри, читався б кладкою", () => {
    const spots = Array.from({ length: 200 }, (_, at) => at * 0.4 - 40);
    for (const place of [(along: number) => [along, 3, -7], (along: number) => [5, 3, along]] as const) {
      const drops = spots.map((along) => findBedLevel(...(place(along + 2) as [number, number, number])) - findBedLevel(...(place(along) as [number, number, number])));
      expect(drops.filter((drop) => Math.abs(drop) < 0.1).length / drops.length).toBeLessThan(0.25);
      expect(Math.min(...drops)).toBeLessThan(-0.2);
      expect(Math.max(...drops)).toBeGreaterThan(0.2);
    }
  });
  it("виступають зі стіни нерівно, та не далі за 0,8 м", () => {
    const reach = levels.map((level) => findCaveLedge(level * 0.3, level % 7, level * 0.17, level > 0));
    expect(Math.min(...reach)).toBeGreaterThan(0);
    expect(Math.max(...reach)).toBeLessThan(0.8);
    expect(Math.max(...reach) - Math.min(...reach)).toBeGreaterThan(0.35);
  });
  it("на кожних п'ятнадцяти метрах стіни мають велику нішу й великий виступ", () => {
    const findMiddle = (along: number, from: number) => Array.from({ length: 30 }, (_, row) => findCaveLedge(along, row * 0.2, from, false)).reduce((sum, value) => sum + value) / 30;
    for (const from of [-40, -7, 12, 31]) {
      const middles = Array.from({ length: 30 }, (_, at) => findMiddle(from + at * 0.5, from));
      expect(Math.max(...middles) - Math.min(...middles)).toBeGreaterThan(0.25);
    }
  });
});

describe("узор каменю на рівному краю провалля", () => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  createWorldMaterial(createSharedUniforms(), "terrain").onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as never);
  const [, spread] = shader.fragmentShader.match(/vec3 turned=pow\((.+?),vec3\(5\.\)\);/) ?? [];
  const smoothstep = (from: number, to: number, value: number) => { const share = Math.min(1, Math.max(0, (value - from) / (to - from))); return share * share * (3 - 2 * share); };
  /// normal — згладжена нормаль вершин, plane — нормаль самої грані.
  const findShareFromAbove = (normal: number[], plane: number[]) => {
    const mixed = normal.map((value, axis) => value * 0.35 + plane[axis] * 0.65);
    const [facing, flat] = [[mixed[0], Math.min(mixed[1], normal[1]), mixed[2]], plane].map(([x, y, z]) => ({ x, y, z }));
    const turned = new Function("facing", "plane", "vec3", "max", "smoothstep", `return ${spread}`)(facing, flat, (...parts: number[]) => parts, Math.max, smoothstep) as number[] | typeof facing;
    const weights = (Array.isArray(turned) ? turned : [turned.x, turned.y, turned.z]).map((value) => value ** 5);
    return weights[1] / weights.reduce((sum, value) => sum + value);
  };
  it("лягає згори на рівну й похилу грань зі стінною нормаллю, а на саму стіну — збоку", () => {
    expect(findShareFromAbove([0, 0.27, 0.96], [0, 1, 0.01])).toBeGreaterThan(0.95);
    expect(findShareFromAbove([0, 0.7, 0.71], [0, 0.15, 0.99])).toBeLessThan(0.05);
    expect(findShareFromAbove([0, 0.3, 0.95], [0, 0.82, 0.57])).toBeGreaterThan(0.6);
  });
});

describe("холодне заповнення печери", () => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  createWorldMaterial(createSharedUniforms(), "terrain").onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as never);
  const [, pale, dim, most, reached] = shader.fragmentShader.match(/indirectDiffuse\*=mix\(1\.,clamp\(([\d.]+)\/max\(dot\(diffuseColor\.rgb,vec3\([\d.,]+\)\),([\d.]+)\),1\.,([\d.]+)\),under\*smoothstep\(0\.,([\d.]+),dot\(bounced\.rgb,vec3\([\d.,]+\)\)\)\);/)!.map(Number);
  const findFill = (tone: number, lamps = reached) => {
    const share = Math.min(1, lamps / reached);
    return tone * (1 + (Math.min(most, Math.max(1, pale / Math.max(tone, dim))) - 1) * share * share * (3 - 2 * share));
  };

  it("на темній породі читається майже так само, як на світлій солі, а сіль не змінює", () => {
    const [rock, salt] = [0.185, 0.509];
    expect(findFill(salt)).toBeCloseTo(salt);
    expect(findFill(rock) / findFill(salt)).toBeGreaterThan(0.75);
  });

  it("без світла ламп темрява лишається темрявою, а найслабше відлуння вже показує камінь", () => {
    expect(findFill(0.185, 0)).toBe(0.185);
    expect(reached).toBeLessThanOrEqual(0.015);
  });

  it("щілину лишає темнішою за камінь довкола", () => {
    expect(findFill(0.05)).toBeLessThan(findFill(0.185) / 2);
  });
});

describe("земля печери під картинкою мапи", () => {
  it("усе, що світло бере від землі, оголошено й тоді, коли землю загорнуто в блок", () => {
    const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    createWorldMaterial(createSharedUniforms(), "terrain").onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as never);
    const [before, wrapped] = layPicture(shader.fragmentShader).replace(/#define .*/g, "").split("if(printed<1.){");
    const [ground, lit] = wrapped.split("vec2 at=own_at;");
    const names = [...new Set([...ground.matchAll(/(?<![\w.])(\w+)=(?!=)/g)].map(([, name]) => name))].filter((name) => !new RegExp(`(\\w+ |, *)${name}=`).test(before));
    const isUndeclared = (name: string) => {
      const first = lit.match(new RegExp(`(?:(\\b(?:float|int|bool|vec\\d|mat\\d) (?:\\w+, *)*)|(\\w+ |, *))?(?<![\\w.])${name}\\b(=)?`));
      return first !== null && !first[1] && !(first[2] && first[3]);
    };
    expect(names).toEqual(expect.arrayContaining(["under", "film"]));
    expect(names.filter(isUndeclared)).toEqual([]);
  });
});
