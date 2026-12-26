import { BoxGeometry, Frustum, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PointLight, Scene, Vector3, type Camera, type Material, type WebGLRenderer } from "three";
import { describe, expect, it } from "vitest";
import { DepthFirst } from "@/components/games/world3d/depth-first";
import { Lamps } from "@/components/games/world3d/lamps";
import { buildLightVolume } from "@/components/games/world3d/light-volume";
import { PostPipeline } from "@/components/games/world3d/post";
import { StillShadows } from "@/components/games/world3d/still-shadows";
import { EMPTY_RUNTIME, type LightNode } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

const SIDES = [0, 1, 2, 3, 4, 5];
const BODY = { radius: 0.3, figure: { height: 1.8 } };
const makeLight = (at: number) => ({ id: `l${at}`, kind: "light", at: [at, 2000, 0], yaw: 0, style: "torch", power: 60, reach: 6000 }) as unknown as LightNode;
const camera = new PerspectiveCamera();
camera.position.set(0, 2, 5);
const VIEW = { camera, findClear: () => Infinity, findTopLimit: () => Infinity } as unknown as Parameters<Lamps["update"]>[0];

/// Замість відеокарти — список намальованого в кожному боці; обхід сцени той самий, що у WebGLShadowMap.
function openScene(lampSpots: number[], places = lampSpots.length) {
  const buffers = new Map<object, string[][]>();
  const bound: Record<string, string[]> = {};
  let blits = 0;
  let worldDraws = 0;
  const readSides = (map: object) => buffers.get(map) ?? buffers.set(map, SIDES.map(() => [])).get(map)!;
  const renderer = {
    getContext: () => ({ READ_FRAMEBUFFER: "read", DRAW_FRAMEBUFFER: "draw", FRAMEBUFFER: "both", blitFramebuffer: () => { blits += 1; bound.draw.splice(0, Infinity, ...bound.read); } }),
    initRenderTarget: readSides,
    properties: { get: (map: object) => ({ __webglFramebuffer: readSides(map) }) },
    state: { bindFramebuffer: (place: string, side: string[]) => Object.assign(bound, place === "both" ? { read: side, draw: side } : { [place]: side }) },
  } as unknown as WebGLRenderer;
  const [world, scene] = [new Group(), new Group()];
  const still = new StillShadows(renderer, [world]);
  const lamps = new Lamps(places, true, 0, undefined, still);
  scene.add(world, still.seam, lamps.root);
  const state = { house: "хата", hero: "герой 0", isSeamLost: false, isBroken: false };
  const lights = lamps.root.children as PointLight[];
  const show = () => lamps.show(lampSpots.map(makeLight), EMPTY_RUNTIME);
  show();

  const drawSide = (light: PointLight, side: number) => {
    const shadow = light.shadow as unknown as { getCamera: (side: number) => Camera; getFrustum: (side: number) => Frustum; map: { scissorTest: boolean } };
    shadow.getCamera(side);
    const drawn = readSides(shadow.map)[side];
    Object.assign(bound, { read: drawn, draw: drawn });
    if (!shadow.map.scissorTest) drawn.length = 0;
    const frustum = shadow.getFrustum(side);
    const isNothing = frustum.planes[0].constant === -Infinity;
    if (state.isBroken) throw new Error("прохід тіней обірвався");
    for (const part of scene.children) {
      if (part === world && world.visible && !isNothing) { worldDraws += 1; bound.draw.push(state.house); }
      if (part === still.seam && !state.isSeamLost) still.seam.intersectsFrustum(frustum);
    }
    if (!isNothing) bound.draw.push(state.hero);
    expect(bound.draw).toBe(drawn);
  };
  const drawFrames = (count = lampSpots.length + 1) => {
    [blits, worldDraws] = [0, 0];
    for (let frame = 0; frame < count; frame += 1) {
      lamps.update(VIEW, 0.016, 0, () => 1);
      expect(world.visible).toBe(true);
      for (const light of lights) if (light.shadow.needsUpdate) { SIDES.forEach((side) => drawSide(light, side)); light.shadow.needsUpdate = false; }
    }
    return { blits, worldDraws, sides: lights.map(({ shadow }) => readSides(shadow.map!).map((side) => side.join("+"))) };
  };
  return { lamps, state, show, drawFrames, buffers, world, still, countBlits: () => blits };
}

const walk = ({ lamps, state }: ReturnType<typeof openScene>, step: number) => {
  state.hero = `герой ${step}`;
  lamps.refreshAround(new Vector3(3, 0, 0), BODY);
};

const placeWheel = (x: number) => {
  const wheel = new Object3D();
  wheel.position.set(x, 0, 0);
  return wheel;
};

describe("тіні ліхтарів від нерухомого світу", () => {
  it("поки ніхто не ходить, другої карти немає", () => {
    const scene = openScene([0]);
    expect(scene.drawFrames()).toMatchObject({ blits: 0, worldDraws: 6, sides: [SIDES.map(() => "хата+герой 0")] });
    expect(scene.buffers.size).toBe(1);
    scene.lamps.refreshAround(new Vector3(60, 0, 0), BODY);
    scene.lamps.refreshShadows();
    expect(scene.drawFrames().worldDraws).toBe(6);
    expect(scene.buffers.size).toBe(1);
  });

  it("для того, хто йде, світ малюється раз, а далі копіюється з карти", () => {
    const scene = openScene([0]);
    scene.drawFrames();
    walk(scene, 1);
    const first = scene.drawFrames();
    expect(first).toMatchObject({ blits: 2, worldDraws: 2 });
    walk(scene, 2);
    const second = scene.drawFrames();
    expect(second).toMatchObject({ blits: 2, worldDraws: 0 });
    expect(second.sides[0].filter((side) => side === "хата+герой 2")).toHaveLength(2);
    expect(second.sides[0].filter((side) => side === "хата+герой 0")).toHaveLength(4);
  });

  it("світ змінився — копія більше не годиться", () => {
    const scene = openScene([0]);
    for (const step of [1, 2]) { walk(scene, step); scene.drawFrames(); }
    scene.state.house = "хата без дверей";
    scene.lamps.refreshShadows();
    walk(scene, 3);
    expect(scene.drawFrames()).toMatchObject({ worldDraws: 6, sides: [SIDES.map(() => "хата без дверей+герой 3")] });
    walk(scene, 4);
    expect(scene.drawFrames()).toMatchObject({ worldDraws: 0 });
  });

  it("лампа на новому місці не показує тіней зі старого", () => {
    const spots = [0];
    const scene = openScene(spots);
    for (const step of [1, 2]) { walk(scene, step); scene.drawFrames(); }
    spots[0] = 1000;
    scene.state.house = "хата збоку";
    scene.show();
    for (let frame = 0; frame < 60; frame += 1) scene.drawFrames();
    walk(scene, 3);
    expect(scene.drawFrames().sides[0].every((side) => side.startsWith("хата збоку+"))).toBe(true);
  });

  it("місце дісталося іншій лампі — копія від попередньої не годиться", () => {
    const scene = openScene([0, 60_000], 1);
    for (const step of [1, 2]) { walk(scene, step); scene.drawFrames(); }
    scene.state.house = "хата збоку";
    camera.position.x = 60;
    camera.updateMatrixWorld();
    for (let frame = 0; frame < 60; frame += 1) scene.drawFrames(1);
    scene.state.hero = "герой 3";
    scene.lamps.refreshAround(new Vector3(63, 0, 0), BODY);
    const { sides } = scene.drawFrames();
    camera.position.x = 0;
    camera.updateMatrixWorld();
    expect(scene.countBlits()).toBeGreaterThan(0);
    expect(sides[0].every((side) => side.startsWith("хата збоку+"))).toBe(true);
  });

  it("колесо, що крутиться, малюється поверх запамʼятаного світу й чекає, доки намалюють тих, хто йде", () => {
    const scene = openScene([0, 3000]);
    const wheel = placeWheel(3);
    const turn = () => scene.lamps.refreshTurning(wheel, 0.9);
    for (let frame = 0; frame < 9; frame += 1) { turn(); scene.drawFrames(1); }
    turn();
    const turned = scene.drawFrames(1);
    expect(turned.worldDraws).toBe(0);
    expect(turned.blits).toBeGreaterThan(0);
    for (let step = 1; step < 6; step += 1) {
      turn();
      scene.state.hero = `герой ${step}`;
      scene.lamps.refreshAround(new Vector3(-6.5, 0, 0), BODY);
      const { sides } = scene.drawFrames(1);
      expect(sides[0].filter((side) => side.endsWith(`герой ${step}`)).length).toBeGreaterThan(0);
    }
  });

  it("колесо перемальовує лише лампа, що бачить обід: за стіною чи навпроти самої осі тінь стоїть", () => {
    const scene = openScene([0, 6000]);
    const wheel = placeWheel(3);
    const countDraws = () => {
      const drawn = scene.lamps.root.children.map(() => 0);
      for (let frame = 0; frame < 6; frame += 1) {
        scene.lamps.refreshTurning(wheel, 0.9);
        scene.lamps.update(VIEW, 0.016, 0, () => 1);
        (scene.lamps.root.children as PointLight[]).forEach(({ shadow }, index) => { drawn[index] += Number(shadow.needsUpdate); shadow.needsUpdate = false; });
      }
      return drawn;
    };
    const isRim = ({ y, z }: Vector3) => Math.hypot(y - wheel.position.y - 0.9, z - wheel.position.z) > 0.4;
    const stopAtWall = (from: Vector3, to: Vector3) => (from.x > 1 && isRim(to) ? from.distanceTo(to) : from.distanceTo(to) / 2);
    scene.drawFrames();
    expect(countDraws()).toEqual([3, 3]);
    scene.lamps.survey(stopAtWall);
    scene.drawFrames();
    expect(countDraws()).toEqual([0, 6]);
    scene.show();
    scene.drawFrames();
    expect(countDraws()).toEqual([3, 3]);
  });

  it("у млині колеса не бачить жодна лампа: воно за стіною, а в хату виходить лише вісь", () => {
    const { nodes } = buildWorldFromTemplate("mill");
    const { findClear } = buildLightVolume(nodes, EMPTY_RUNTIME, { min: new Vector3(-14, -4, -14), max: new Vector3(14, 12, 14) }, { isUnderground: false, daylight: 0 });
    const lamps = new Lamps(nodes.filter(({ kind }) => kind === "light").length, true);
    const { at } = nodes.find(({ id }) => id === "mill-wheel")!;
    const wheel = new Object3D();
    wheel.position.set(at[0] / 1000, at[1] / 1000, at[2] / 1000);
    const lights = lamps.root.children as PointLight[];
    const countTurned = () => {
      for (const { shadow } of lights) shadow.needsUpdate = false;
      lamps.refreshTurning(wheel, 2.6);
      for (const _ of lights) lamps.update(VIEW, 0.016, 0, () => 1);
      return lights.filter(({ shadow }) => shadow.needsUpdate).length;
    };
    lamps.show(nodes, EMPTY_RUNTIME);
    for (let frame = 0; frame < 30; frame += 1) lamps.update(VIEW, 0.016, 0, () => 1);
    expect(countTurned()).toBeGreaterThan(2);
    lamps.survey(findClear);
    expect(countTurned()).toBe(0);
  });

  it("кожна лампа тримає свою копію", () => {
    const scene = openScene([0, 1000]);
    for (const step of [1, 2, 3]) { walk(scene, step); scene.drawFrames(); }
    walk(scene, 4);
    const { sides, worldDraws } = scene.drawFrames();
    expect(worldDraws).toBe(0);
    expect(sides.flat().every((side) => /^хата\+герой \d$/.test(side))).toBe(true);
    expect(scene.buffers.size).toBe(4);
  });

  it("прохід тіней обірвався до шва — у наступному кадрі світ видно ще до основного проходу", () => {
    const scene = openScene([0]);
    for (const step of [1, 2]) { walk(scene, step); scene.drawFrames(); }
    walk(scene, 3);
    scene.state.isBroken = true;
    expect(() => scene.drawFrames()).toThrow("обірвався");
    expect(scene.world.visible).toBe(false);
    scene.state.isBroken = false;
    const { sides } = scene.drawFrames();
    expect(sides[0].filter((side) => side === "хата+герой 3")).toHaveLength(2);
    expect(sides[0].filter((side) => side === "хата+герой 1")).toHaveLength(4);
  });

  it("до шва не дійшло — ні сонце, ні інша лампа не збережуть чужого боку", () => {
    const scene = openScene([0, 1000]);
    scene.drawFrames();
    scene.state.isSeamLost = true;
    walk(scene, 1);
    expect(scene.drawFrames(1).blits).toBe(0);
    scene.state.isSeamLost = false;
    scene.still.seam.intersectsFrustum(new Frustum());
    expect([scene.world.visible, scene.countBlits()]).toEqual([true, 0]);
    walk(scene, 2);
    expect(scene.drawFrames()).toMatchObject({ blits: 6, worldDraws: 6 });
    walk(scene, 3);
    const { sides, worldDraws } = scene.drawFrames();
    expect(worldDraws).toBe(0);
    expect(sides.flat().every((side) => /^хата\+герой \d$/.test(side))).toBe(true);
  });

  it("відомий бік сховав світ, а до шва не дійшло — новий бік того ж кадру світ однаково має", () => {
    const scene = openScene([0]);
    for (const step of [1, 2]) { walk(scene, step); scene.drawFrames(); }
    scene.state.isSeamLost = true;
    walk(scene, 3);
    scene.lamps.refreshAround(new Vector3(-3, 0, 0), BODY);
    expect(scene.drawFrames(1).worldDraws).toBeGreaterThan(0);
  });

  it("останній бік чекав на шов — чужа карта його не збереже", () => {
    const scene = openScene([0]);
    scene.drawFrames();
    scene.state.isSeamLost = true;
    scene.lamps.refreshAround(new Vector3(0, 0, -3), BODY);
    scene.drawFrames(1);
    scene.still.seam.intersectsFrustum(new Frustum());
    expect(scene.countBlits()).toBe(0);
  });

  it("шов нічого не малює і не лягає під промінь", () => {
    const { seam } = new StillShadows({} as WebGLRenderer, [new Object3D()]);
    expect([seam.isMesh, seam.castShadow, seam.frustumCulled, seam.intersectsFrustum(new Frustum())]).toEqual([true, true, true, false]);
  });

  it("прогрів сцени минає шов і гріє решту: колір, тіні ліхтарів і прохід глибини", async () => {
    const [scene, seen] = [new Scene(), [] as Material[]];
    const { seam } = new StillShadows({} as WebGLRenderer, [new Object3D()]);
    const [material, land] = [new MeshStandardMaterial(), new MeshStandardMaterial()];
    const { looks } = new DepthFirst({ solid: material, terrain: land }, (kind, pass) => Object.assign(new MeshStandardMaterial(), { name: `${kind} ${pass}` }));
    const wall = Object.assign(new Mesh(new BoxGeometry(), material), { castShadow: true });
    scene.add(seam, wall, Object.assign(new PointLight(), { castShadow: true }));
    const renderer = {
      extensions: { has: () => true }, info: { programs: [], render: { frame: 0 } }, properties: { get: () => ({}) }, getContext: () => ({ fenceSync: () => null }), getRenderTarget: () => null, setRenderTarget: () => {},
      compile: (shown: Scene) => { if (shown === scene) seen.push(wall.material as Material); },
    } as unknown as WebGLRenderer;
    await new PostPipeline(renderer, true, 4).compile(scene, new PerspectiveCamera(), looks);
    expect(seen.map(({ name, type }) => name || type)).toEqual(["MeshStandardMaterial", "MeshDistanceMaterial", "solid depth", "solid seen"]);
    expect([wall.material, "material" in seam]).toEqual([material, false]);
  });
});
