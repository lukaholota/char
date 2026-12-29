import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { ShaderLib, Vector3, type WebGLProgramParametersWithUniforms } from "three";
import { describe, expect, it } from "vitest";
import { SURFACE_LAYERS } from "@/components/games/world3d/surface-layers";
import { createSharedUniforms, createWorldMaterial, type WorldKind } from "@/components/games/world3d/world-material";
import { openWholePack } from "./open-packs";

const FOLDER = "public/world3d/structures";
type PackFile = { file: string; bytes: number; sha256: string };
const manifest = JSON.parse(readFileSync(`${FOLDER}/manifest.json`, "utf8")) as { packs: Record<string, PackFile & { near: PackFile; models: Record<string, { triangles: number[]; box: number[][] }> }> };
const ALL = Object.values(manifest.packs).flatMap(({ models }) => Object.entries(models));

describe("модулі архітектури", () => {
  it("набори на диску ті самі, що в описі, і модулів вистачає на серію", () => {
    expect(readdirSync(FOLDER).filter((file) => file.endsWith(".bin")).sort()).toEqual(Object.keys(manifest.packs).flatMap((name) => [`${name}.bin`, `${name}-near.bin`]).sort());
    expect(ALL.filter(([name]) => /^(fortress|village|ruin)-/.test(name)).length).toBeGreaterThanOrEqual(35);
  });
  it.each(Object.keys(manifest.packs))("%s: сітки відповідають опису, шари відомі", (pack) => {
    for (const [name, { levels }] of openWholePack(FOLDER, pack)) {
      expect(levels.map((level) => level!.index!.count / 3), name).toEqual(manifest.packs[pack].models[name].triangles);
      for (const level of levels) {
        const { position, normal, uv, color, meta } = level!.attributes;
        expect([normal, uv, color, meta].map(({ count }) => count), name).toEqual(Array(4).fill(position.count));
        const layers = new Set(Array.from({ length: meta.count }, (_, at) => meta.getX(at)));
        expect([...layers].filter((layer) => !SURFACE_LAYERS[layer]), name).toEqual([]);
      }
    }
  });
  it("у маніфесті відбиток і розмір обох файлів набору", () => {
    for (const { near, ...far } of Object.values(manifest.packs)) for (const { file, bytes, sha256 } of [far, near]) {
      const packed = readFileSync(`${FOLDER}/${file}`);
      expect([packed.length, createHash("sha256").update(packed).digest("hex")], file).toEqual([bytes, sha256]);
    }
  });
  it("край соляної плити сходить у підлогу полого, а не темною стінкою", () => {
    for (const level of openWholePack(FOLDER, "cave").get("saltPlate")!.levels) {
      const [spots, index] = [level!.getAttribute("position"), level!.getIndex()!];
      const faces = Array.from({ length: index.count / 3 }, (_, at) => {
        const [a, b, c] = [0, 1, 2].map((corner) => new Vector3().fromBufferAttribute(spots, index.getX(at * 3 + corner)));
        return b.sub(a).cross(c.sub(a));
      });
      const area = (list: Vector3[]) => list.reduce((sum, face) => sum + face.length() / 2, 0);
      expect(area(faces.filter((face) => face.y < face.length() * 0.8))).toBeLessThan(0.01);
      expect(area(faces)).toBeGreaterThan(5);
    }
  });
  it.each(["caveColumn", "stalagmite", "stalactite", "dripstoneCurtain"])("%s: сусідні грані натіку сходяться тоном, а не латками", (name) => {
    for (const level of openWholePack(FOLDER, "cave").get(name)!.levels) {
      const { position, color } = level!.attributes;
      const tones = new Map<string, number[]>();
      for (let at = 0; at < position.count; at++) {
        const spot = [position.getX(at), position.getY(at), position.getZ(at)].map((value) => value.toFixed(3)).join();
        tones.set(spot, [...(tones.get(spot) ?? []), color.getY(at)]);
      }
      const jumps = [...tones.values()].filter((shades) => Math.max(...shades) > Math.min(...shades) * 1.15);
      expect(jumps.length / tones.size).toBeLessThan(0.15);
    }
  });
  it("соляна плита світла, як підлога довкола, а шви її не світять рамкою: зблизька вона не ясніша, ніж здалеку", () => {
    const [near, middle] = openWholePack(FOLDER, "cave").get("saltPlate")!.levels.map((level) => {
      const tints = level!.getAttribute("color");
      return Math.max(...Array.from({ length: tints.count }, (_, at) => tints.getY(at)));
    });
    expect(near).toBeLessThan(middle! + 0.02);
    /// Половина в кольорі вершини — власний тон фото, з ним лежить і підлога.
    expect(near).toBeCloseTo(0.5, 1);
  });
  it("соляна плита бере тон підлоги з місця у світі, а решта моделей із солі — власний", () => {
    const buildFragment = (kind: WorldKind) => {
      const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
      createWorldMaterial(createSharedUniforms(), kind).onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as never);
      return shader.fragmentShader;
    };
    const [solid, terrain] = [buildFragment("solid"), buildFragment("terrain")];
    const drawn = solid.slice(solid.indexOf("vec3 findSaltTone("), solid.indexOf("mat3 findFrame("));
    expect(drawn).not.toMatch(/texture|readClouds/);
    for (const code of [solid, terrain]) expect(code.match(/findSaltTone\(/g)).toHaveLength(2);
    const [, layer, from] = solid.match(/isSaltPlate=vKind\.x==(\d+)&&min\(vSurface\.x,vSurface\.y\)>(\d+)\./)!.map(Number);
    for (const [name, { levels }] of Object.keys(manifest.packs).flatMap((pack) => [...openWholePack(FOLDER, pack)])) for (const level of levels) {
      const { uv, meta } = level!.attributes;
      const marked = Array.from({ length: uv.count }, (_, at) => meta.getX(at) === layer && Math.min(uv.getX(at), uv.getY(at)) > from!);
      expect([...new Set(marked)], name).toEqual([name === "saltPlate"]);
    }
  });
  it("далекі рівні дешеві: сотні копій вкладаються в межу кадру", () => {
    for (const [name, { triangles: [near, middle, far] }] of ALL) {
      expect(near, name).toBeLessThanOrEqual(4000);
      expect(middle, name).toBeLessThanOrEqual(1200);
      expect(far, name).toBeLessThanOrEqual(480);
    }
  });
});
