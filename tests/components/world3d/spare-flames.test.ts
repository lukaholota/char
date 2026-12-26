import { PerspectiveCamera, Vector3, type PointLight } from "three";
import { describe, expect, it, vi } from "vitest";
import { Cutaway } from "@/components/games/world3d/cutaway";
import { findFlameStrength } from "@/components/games/world3d/exposure";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { isCutAway } from "@/components/games/world3d/lamp-choice";
import { Lamps } from "@/components/games/world3d/lamps";
import { buildLightVolume } from "@/components/games/world3d/light-volume";
import { PartStates } from "@/components/games/world3d/part-states";
import { createSpareFlames } from "@/components/games/world3d/world-material";
import { EMPTY_RUNTIME, type LightNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

type Place = readonly [x: number, y: number, z: number, distance: number, yaw: number, pitch: number];

const PROFILES = ["economy", "light", "high", "ultra"] as const;
const STEP = 1 / 60;
const toMm = ({ x, y, z }: Vector3): [number, number, number] => [x * 1000, y * 1000, z * 1000];

const openScene = (template: "mill" | "salt", isUnderground: boolean) => {
  const { nodes } = buildWorldFromTemplate(template);
  const space = buildWorldSpace(nodes);
  const volume = buildLightVolume(nodes, EMPTY_RUNTIME, { min: new Vector3(-40, -10, -40), max: new Vector3(40, 24, 40) }, { isUnderground, daylight: isUnderground ? 0 : 1 });
  const flames = nodes.filter((node): node is LightNode => node.kind === "light").map(({ id, at, style }) => ({ id, style, at: new Vector3(...at).divideScalar(1000) }));
  const findStrength = (at: Vector3) => findFlameStrength(isUnderground ? 0 : 1, volume.readFlameSky(at));
  return { nodes, space, volume, flames, findStrength };
};
type Scene = ReturnType<typeof openScene>;

const openView = ({ nodes, space, volume, flames, findStrength }: Scene, { lamps: count, spareFlames, hasLampShadows }: ReturnType<typeof findGraphics>, limit = count) => {
  const camera = new PerspectiveCamera(42, 1.6, 0.1, 300);
  const cutaway = new Cutaway(new PartStates());
  cutaway.show(nodes, () => 0);
  const shared = createSpareFlames();
  const lamps = new Lamps(count, hasLampShadows, spareFlames, shared);
  lamps.limit = limit;
  lamps.show(nodes, EMPTY_RUNTIME);
  lamps.survey(volume.findClear, (from, to) => space.findRayHit(toMm(from), toMm(to))?.supportId);
  const findClear = (from: Vector3, to: Vector3) => (space.findRayHit(toMm(from), toMm(to), cutaway.findTopLimit)?.share ?? 1) * from.distanceTo(to);
  const view = { camera, findClear, findTopLimit: cutaway.findTopLimit };
  const step = ([x, y, z, distance, yaw, pitch]: Place) => {
    const target = new Vector3(x, y + 0.6, z);
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    cutaway.update({ at: toMm(new Vector3(x, y, z)), camera: camera.position, distance }, space, STEP);
    lamps.update(view, STEP, 0, findStrength);
  };
  /// Скільки світла лягає від полумʼя, рахуючи й справжній ліхтар, і запасну пляму.
  const readGlow = ({ at }: Scene["flames"][number]) => {
    const real = (lamps.root.children as PointLight[]).filter(({ position, intensity }) => intensity > 0 && position.distanceTo(at) < 0.01).reduce((sum, { intensity, color }) => sum + intensity * color.r, 0);
    const spares = Array.from({ length: shared.uSpareCount.value }, (_, index) => shared.uSpareFlames.value.slice(index * 2, index * 2 + 2));
    return real + spares.filter(([spot]) => new Vector3(spot.x, spot.y, spot.z).distanceTo(at) < 0.01).reduce((sum, [, glow]) => sum + glow.x, 0);
  };
  const isShown = ({ id, at }: Scene["flames"][number]) => {
    const spot = at.clone().project(camera);
    return Math.max(Math.abs(spot.x), Math.abs(spot.y)) < 0.95 && spot.z < 1 && !isCutAway(at, id, view) && findClear(camera.position, at) > camera.position.distanceTo(at) - 0.3;
  };
  return { step, readGlow, lamps, listShown: () => flames.filter((flame) => flame.style !== "crystal" && flame.style !== "bare" && isShown(flame)) };
};

const SCENES = {
  mill: { scene: openScene("mill", false), fire: "light-hearth", places: { eyes: [-7, 0, -1, 2, 0.6, 0.1], tactical: [-6, 0, -4, 26, 0.45, 0.9], top: [0, 0, 0, 55, 0, 1.5], away: [6, 0, 14, 0.1, 0.5, 0] } },
  salt: { scene: openScene("salt", true), fire: "altar", places: { eyes: [2, 2.5, -18, 6, 0.1, 0.15], tactical: [2, 2.5, -20, 24, 0.3, 0.8], top: [0, 0, 2, 24, 0.5, 0.8], away: [1, 0, 14, 0.1, 0, 0] } },
} as const satisfies Record<string, { scene: Scene; fire: string; places: Record<string, Place> }>;

vi.setConfig({ testTimeout: 60_000 });

describe.each(["mill", "salt"] as const)("полумʼя в кадрі завжди кладе пляму: %s", (name) => {
  const { scene, places, fire } = SCENES[name];

  it.each(PROFILES)("профіль %s, з місця на місце", (profile) => {
    const graphics = findGraphics(profile);
    for (const limit of [graphics.lamps, Math.ceil(graphics.lamps / 2)]) {
      const view = openView(scene, graphics, limit);
      for (const place of ["eyes", "tactical", "top", "away", "tactical", "eyes", "top"] as const) {
        for (let frame = 0; frame < 90; frame += 1) view.step(places[place]);
        const shown = view.listShown();
        /// Згори помост вівтаря зрізано разом із полумʼям, тож там досить будь-якого видимого вогню.
        if (place !== "away") expect(shown.some(({ id }) => id.includes(place === "top" ? "" : fire)), `${place}: вогонь у кадрі`).toBe(true);
        /// Свічка між двома вогнищами може лишитися без своєї плями: стіна за нею однаково світла.
        const isLit = (flame: Scene["flames"][number]) => shown.some((other) => other.at.distanceTo(flame.at) < 4 && view.readGlow(other) > 0);
        expect(shown.filter((flame) => !isLit(flame)).map(({ id }) => id), `${place}, місць ${limit}`).toEqual([]);
      }
    }
  });

  it.each(PROFILES)("профіль %s: ліхтар поступається плямі й вертається без стрибка яскравості", (profile) => {
    const graphics = findGraphics(profile);
    const view = openView(scene, { ...graphics, spareFlames: 6 });
    for (let frame = 0; frame < 90; frame += 1) view.step(places.tactical);
    const [flame] = view.listShown().filter(({ id }) => id.includes(fire));
    const settled = view.readGlow(flame);
    for (const limit of [0, graphics.lamps]) {
      view.lamps.limit = limit;
      for (let frame = 0; frame < 90; frame += 1) {
        view.step(places.tactical);
        expect(Math.abs(view.readGlow(flame) / settled - 1)).toBeLessThan(0.15);
      }
    }
  });
});
