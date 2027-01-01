import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Scene, Quaternion, Line3, Vector3, type InstancedBufferGeometry } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bareBone } from "@/components/games/world3d/effects/body-shapes";
import { EffectStage, type EffectBase, type EffectShow } from "@/components/games/world3d/effects/effect-stage";
import { stageStep } from "@/components/games/world3d/effects/stage-steps";
import { growWorm } from "@/components/games/world3d/effects/worm-body";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import { FLASH_SECONDS } from "@/rules/world3d/combat/impacts";
import type { BodyStep, DoubleStep, EffectStep, LiquidStep, RiftStep, SignStep, StructureStep, ThreadStep } from "@/rules/world3d/spells/effect-steps";
import { build, creep, double, fume, inscribe, lick, limb, pour, puff, react, rift, summon, thread, wind } from "@/rules/world3d/spells/presentation-parts";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";

const FRAME = 0.05;
const LASTS = 1000;
const WAYS: ThreadStep["way"][] = ["hand", "links", "ground", "rise", "coil", "rings", "net", "knot", "spokes", "brow", "lean", "claws", "script", "vines", "gashes"];
const LIQUIDS: LiquidStep["form"][] = ["crown", "stream", "jets", "runs", "bubble", "pool", "globe", "whirlpool", "breaker", "roller", "mire"];
const GASES = ["heap", "bank", "seethe", "steam", "boil", "shroud", "draft", "surge", "creep", "window"] as const;
const LIGHTS = ["beam", "storm", "triad", "well", "ray"] as const;
const MOTIONS: DoubleStep["motion"][] = ["split", "join", "slice", "loom", "stand", "lie"];
const SPIRITS = ["soul", "echo", "ancestor"] as const;
const MATTERS: SignStep["matter"][] = ["chalk", "burnt", "carved", "frost", "wax"];
const RIFTS: [RiftStep["shape"], RiftStep["inside"]][] = [["slit", "void"], ["round", "passage"], ["arch", "light"], ["slit", "hollow"]];
const BUILDINGS: StructureStep["form"][] = ["wall", "tower", "fort", "dome", "door", "cage", "temple", "keep"];
/// Око ліпиться в коді, тож тіло перевіряється без моделей із мережі.
const BODIES: BodyStep["matter"][] = ["hide", "stone", "plates", "fire", "smoke", "spirit", "veil", "wisp"];
const GROWN = ["tentacles", "horse", "sword", "skeleton", "golem", "flame", "shade", "dryad", "worm", "ghoul", "corpse", "homunculus", "envoy", "vision", "bird"] as const;
const BODY_LASTS = 2400;
const PALETTE = { core: "#ffffff", body: "#aa3322", edge: "#662211", dark: "#110000" };

beforeEach(() => {
  const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
});
afterEach(() => vi.unstubAllGlobals());

function openShow(isCalm: boolean, hasSkeleton: boolean) {
  const scene = new Scene();
  const actors = [0, 3, 5].map((x, index) => {
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    const spot = new Vector3(x, 0, 0);
    const findJoint = () => ({ spot: spot.clone().setY(1), turn: new Quaternion() });
    return { key: `hero:${index}`, yaw: 0, spot, figure: { height: 1.8, root, offerPalm: vi.fn(), findForwardHand: () => null, ...(hasSkeleton && { findJoint }) } };
  });
  const renderer = { compileAsync: () => ({ then: (go: () => void) => go() }), getRenderTarget: () => null, getClearColor: (into: Color) => into, getClearAlpha: () => 1, setRenderTarget: vi.fn(), setClearColor: vi.fn(), render: vi.fn() };
  const base = { quality: "high", isCalm, wake: vi.fn(), crew: { list: () => actors }, stage: { renderer, shared: createSharedUniforms(), scene, space: { listSurfaces: () => [{ y: 0 }], findRayHit: () => null, findWaterTop: () => null }, rig: { now: { yaw: 0, pitch: 0.7 }, camera: { position: new Vector3(0, 8, 12) } } } } as unknown as EffectBase;
  const stage = new EffectStage(base);
  const [origin, ...points] = actors.map(({ spot }) => spot.clone().setY(1.2));
  const colors = Object.fromEntries(Object.entries(PALETTE).map(([name, tone]) => [name, new Color(tone)])) as EffectShow["colors"];
  const show = { cue: {}, startAt: 0, from: origin, towards: new Vector3(1, 0, 0), findPalm: () => origin.clone(), findNearby: () => points, origin, center: points[0], schedule: { impact: 100, flightAt: 0 }, marks: points.map((point) => ({ target: null, point, impactAt: 0.1 })), palette: PALETTE, colors, roll: () => 0.4, isCalm } as unknown as EffectShow;
  return { stage, show, scene, actors };
}

/// Скільки показано й чи всі записані місця — справжні числа.
function readShown({ scene }: ReturnType<typeof openShow>) {
  const shown: Mesh[] = [];
  scene.traverseVisible((mesh) => { if (mesh instanceof Mesh) shown.push(mesh); });
  const isFinite = shown.every(({ geometry }) => Object.entries((geometry as InstancedBufferGeometry).attributes).filter(([name]) => name.startsWith("i")).every(([, { array }]) => array.every(Number.isFinite)));
  return { count: shown.length, isFinite };
}

const STEPS: [string, EffectStep][] = [
  ...WAYS.map((way): [string, EffectStep] => [`нитка ${way}`, thread(way, "targets", 3, 0.01, LASTS)]),
  ...LIQUIDS.map((form): [string, EffectStep] => [`рідина ${form}`, pour(form, "targets", 2, 0.3, LASTS)]),
  ...GASES.map((form): [string, EffectStep] => [`хмара ${form}`, fume("center", 3, 2, LASTS, { form })]),
  ...LIGHTS.map((form): [string, EffectStep] => [`світло ${form}`, puff("shaft", form === "ray" ? "hand" : "center", 1, LASTS, 200, { form, tall: 6 })]),
  ...MOTIONS.map((motion): [string, EffectStep] => [`двійник ${motion}`, double("shadow", "targets", motion, [0.5, 0, 0], LASTS)]),
  ...SPIRITS.flatMap((spirit) => MOTIONS.map((motion): [string, EffectStep] => [`привид ${spirit} ${motion}`, double("ghost", "targets", motion, [0.5, 0, 0], LASTS, { spirit })])),
  ...RIFTS.map(([shape, inside]): [string, EffectStep] => [`розріз ${shape} ${inside}`, rift(shape, inside, "targets", 1, 2, LASTS)]),
  ["прохід у площині стіни", rift("arch", "passage", "targets", 1, 2, LASTS, { onWall: 0.4 })],
  ...BUILDINGS.map((form): [string, EffectStep] => [`споруда ${form}`, build(form, "targets", 3, 2, LASTS)]),
  ...BODIES.map((matter): [string, EffectStep] => [`тіло ${matter}`, limb("eye", matter, "targets", 1, BODY_LASTS)]),
  ...GROWN.map((form): [string, EffectStep] => [`тіло ${form}`, limb(form, "smoke", "targets", 1, BODY_LASTS)]),
  ...MATTERS.map((matter): [string, EffectStep] => [`знак ${matter}`, inscribe("rune", matter, "targets", 1, LASTS, { lightsMs: 200 })]),
  ["язики по лезу", lick("bright", "hand", 12, 0.2, 0.1, LASTS, { blade: 1.15 })],
  ["золото біжить по лезу", lick("bright", "hand", 12, 0.2, 0.1, LASTS, { blade: 1.15, isRunning: true })],
  ["вогонь перестрибує між цілями", lick("bright", "targets", 12, 0.3, 0.2, LASTS, { leaps: true })],
  ["розряд ланцюгом у землю", { kind: "beam", from: "impact", at: 0, lasts: LASTS, path: "jagged", along: "links", width: 0.08, branches: 2 }],
  ...(["breath", "read", "retold"] as const).map((course): [string, EffectStep] => [`слова ${course}`, { kind: "syllables", from: "impact", at: 0, lasts: LASTS, count: 4, course }]),
  ["нитки в тих, хто поруч", thread("lean", "targets", 3, 0.01, LASTS, { isNearby: true })],
];

const NET_ON_TOKEN: [string, EffectStep] = ["нитка net на фігурці без скелета", thread("net", "targets", 3, 0.01, LASTS)];

for (const isCalm of [false, true]) {
  it.each([...STEPS, NET_ON_TOKEN])(`%s видно в розпалі й нічого не лишається після; спокійно: ${isCalm}`, async (_, step) => {
    const open = openShow(isCalm, step !== NET_ON_TOKEN[1]);
    const { stage, show, scene } = open;
    const before = scene.children.length;
    const idle = readShown(open).count;
    const run = (seconds: number) => { for (let passed = 0; passed < seconds && stage.clock.isBusy; passed += FRAME) stage.update(FRAME); };
    stage.clock.keepUntil(step.lasts / 1000 + 0.3);
    stage.stageShow(() => { stageStep(stage, show, step); stage.flush(); });
    if (step.kind === "body") await stage.bodies.load(step.form);
    stage.depth.mesh.visible = false;
    run(0.6);
    stage.depth.mesh.visible = false;
    const shown = readShown(open);
    expect(shown.count).toBeGreaterThan(idle);
    expect(shown.isFinite).toBe(true);
    run(step.lasts / 1000 + 0.5);
    expect(readShown(open).count).toBe(idle);
    /// Колючки лоз — сітка речей, яку сцена тримає до dispose.
    expect(scene.children).toHaveLength(before + (step.kind === "thread" && step.way === "vines" ? 1 : 0));
    stage.dispose();
    expect(scene.children).toHaveLength(0);
  });
}

it("рука тримає долоню, поки до неї тягнуться нитки", () => {
  const { stage, show, actors } = openShow(false, true);
  stage.clock.keepUntil(1);
  stage.stageShow(() => stageStep(stage, show, thread("hand", "targets", 2, 0.01, LASTS)));
  stage.update(FRAME);
  expect(actors[0].figure.offerPalm).toHaveBeenCalled();
});

it("смуга сонця йде за долонею, поки рука простягнута", () => {
  const { stage, show, actors } = openShow(false, true);
  const palm = new Vector3(0, 1.2, 0);
  stage.clock.keepUntil(1);
  stage.stageShow(() => stageStep(stage, { ...show, findPalm: () => palm }, puff("shaft", "hand", 0.7, LASTS, 200, { form: "ray", tall: 6 })));
  palm.setY(1.5);
  stage.update(FRAME);
  const ray = stage.volumes.meshes.find(({ visible }) => visible)!;
  expect(ray.position.toArray()).toEqual([3, 1.5, 0]);
  expect(actors[0].figure.offerPalm).toHaveBeenCalled();
});

it("петлі стягуються по ширині рук, а спереду сплюснуті до грудей", () => {
  const { stage, show, actors } = openShow(false, true);
  const joints: Record<string, [number, number, number]> = { spine_03: [0, 1.3, 0], upperarm: [0.2, 1.4, 0], lowerarm: [0.24, 1.1, 0], hand: [0.24, 0.85, 0.05] };
  const { spot, figure } = actors[1];
  const findJoint = (name: string) => { const [x, y, z] = joints[name.replace(/_[lr]$/, "")] ?? [0, 1, 0]; return { spot: spot.clone().add(new Vector3(name.endsWith("_r") ? -x : x, y, z)), turn: new Quaternion() }; };
  Object.assign(figure, { findJoint });
  stage.clock.keepUntil(1);
  stage.stageShow(() => stageStep(stage, show, { ...thread("rings", "targets", 1, 0.03, LASTS, { radius: 0.9 }), place: "targets" }));
  stage.update(0.12);
  stage.update(FRAME);
  const read = (name: string) => [...stage.threads.meshes[0].geometry.getAttribute(name).array.slice(0, 4)];
  expect(read("iLook")[1]).toBeGreaterThan(0.24);
  expect(read("iLook")[1]).toBeLessThan(0.33);
  expect(read("iCore")[3]).toBeGreaterThan(0.25);
  stage.dispose();
});

it("пащу хробака не затягує перетинка", () => {
  const { corners } = growWorm();
  const faces = Array.from({ length: corners.length / 3 }, (_, at) => corners.slice(at * 3, at * 3 + 3).map(({ spot }) => spot)).filter((face) => face.every(({ y }) => y > 0.9));
  const longest = Math.max(...faces.flatMap(([a, b, c]) => [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)]));
  expect(longest).toBeLessThan(0.09);
});

it("здриг від чар не запалює спалах удару вдруге", () => {
  const { stage, show, actors } = openShow(false, true);
  const strike = vi.fn();
  Object.assign(stage.base.crew, { strike });
  Object.assign(actors[1], { blow: { at: FLASH_SECONDS / 2, stopSeconds: 0.05, tint: new Color(0.2, 0.2, 0.2) } });
  stage.clock.keepUntil(1);
  stage.stageShow(() => stageStep(stage, show, react("freeze", 1, LASTS)));
  stage.update(0.2);
  expect(strike.mock.calls[0][1].tint.r).toBeCloseTo(0.1);
  stage.dispose();
});

it.each([["sink", -0.3], ["lift", 0.3]] as const)("тіло від %s зсувається на %s м", (motion, meters) => {
  const { stage, show, actors } = openShow(false, true);
  const raise = vi.fn();
  Object.assign(stage.base.crew, { raise });
  stage.clock.keepUntil(1);
  stage.stageShow(() => stageStep(stage, show, react(motion, 0.3, LASTS)));
  stage.update(0.2);
  expect(raise.mock.calls).toEqual([1, 2].map((index) => [actors[index].key, meters, LASTS / 1000]));
  stage.dispose();
});

it("мряка повзе від тіла до тіла, а не стоїть на кожному", () => {
  const { stage, show } = openShow(false, true);
  const cover = vi.spyOn(stage.volumes, "show");
  stageStep(stage, show, creep("source", 0.5, 0.5, 3000));
  expect(cover.mock.calls.map(([{ at, way }]) => [at.x, way.x])).toEqual([[0, 3], [3, 2]]);
});

describe("зникнення справжньої постаті", () => {
  const vanish = (isCalm: boolean) => {
    const { stage, show, actors } = openShow(isCalm, true);
    const body = actors[1].figure.root.children[0];
    const run = (seconds: number) => { for (let passed = 0; passed < seconds && stage.clock.isBusy; passed += FRAME) stage.update(FRAME); };
    stage.clock.keepUntil(LASTS / 1000 + 0.3);
    const owner = stage.stageShow(() => stageStep(stage, show, react("vanish", 1, LASTS)));
    run(0.6);
    expect(body.layers.mask).toBe(0);
    const expectWhole = () => {
      expect([body.layers.mask, body.renderOrder]).toEqual([1, 0]);
      expect(actors[1].figure.root.children).toEqual([body]);
    };
    return { stage, owner, run, expectWhole };
  };

  it.each([false, true])("минає саме; спокійно: %s", (isCalm) => {
    const { stage, run, expectWhole } = vanish(isCalm);
    run(0.55);
    expect(stage.clock.isBusy).toBe(true);
    expectWhole();
    stage.dispose();
  });

  it.each([false, true])("вертається, коли показ скасували чи прибрали сцену; спокійно: %s", (isCalm) => {
    const canceled = vanish(isCalm);
    canceled.stage.cancel(canceled.owner);
    canceled.expectWhole();
    const cleared = vanish(isCalm);
    cleared.stage.clear();
    cleared.expectWhole();
    const closed = vanish(isCalm);
    closed.stage.dispose();
    closed.expectWhole();
  });
});

it.each(["true-polymorph", "polymorph", "animal-shapes", "teleport"])("після %s ціль знову стоїть ціла", (spell) => {
  const { stage, show, actors } = openShow(false, true);
  vi.spyOn(stage.bodies, "load").mockReturnValue(new Promise(() => undefined));
  const steps = findSpellPresentation("RULES_2014", spell)!.steps.filter(({ from }) => from === "impact");
  const body = actors[1].figure.root.children[0];
  const end = 0.1 + Math.max(...steps.map((step) => step.at + ("lasts" in step ? step.lasts : 0))) / 1000;
  stage.clock.keepUntil(end + 0.05);
  stage.stageShow(() => steps.forEach((step) => stageStep(stage, show, step)));
  let wasHidden = false;
  while (stage.clock.isBusy) {
    stage.update(FRAME);
    wasHidden ||= body.layers.mask === 0;
  }
  expect([wasHidden, body.layers.mask, actors[1].figure.root.children]).toEqual([true, 1, [body]]);
  stage.dispose();
});

it("ховає не більше постатей, ніж показ може поставити тіл", () => {
  const { stage, show, actors } = openShow(true, true);
  const crowd = Array.from({ length: 9 }, (_, index) => ({ ...actors[1], key: `crowd:${index}`, spot: new Vector3(3 + index, 0, 0), figure: { ...actors[1].figure, root: new Group().add(new Mesh(new BoxGeometry(), new MeshStandardMaterial())) } }));
  Object.assign(stage.base.crew, { list: () => crowd });
  const marks = crowd.map(({ spot }) => ({ target: null, point: spot.clone().setY(1.2), impactAt: 0.1 }));
  stage.clock.keepUntil(1);
  stage.stageShow(() => stageStep(stage, { ...show, marks } as EffectShow, react("vanish", 1, LASTS)));
  for (let passed = 0; passed < 0.6; passed += FRAME) stage.update(FRAME);
  expect(crowd.filter(({ figure }) => figure.root.children[0].layers.mask === 0)).toHaveLength(6);
  stage.dispose();
});

it("кожна ціль стає своїм звіром зі зграї", () => {
  const { stage, show } = openShow(false, true);
  const load = vi.spyOn(stage.bodies, "load").mockReturnValue(new Promise(() => undefined));
  stageStep(stage, show, summon("wolf", "hide", "targets", 1, BODY_LASTS, { herd: [{ form: "bear", tall: 1.6 }, { form: "snake", tall: 1.3 }] }));
  expect(load.mock.calls.map(([form]) => form)).toEqual(["bear", "snake"]);
  stage.dispose();
});

it("висохлий палець тонший посередині кістки, ніж біля суглобів", () => {
  const shafts = Array.from({ length: 16 }, (_, bone) => new Line3(new Vector3(bone * 0.1, 0.5, 0), new Vector3(bone * 0.1, 1, 0)));
  const measure = (y: number) => Math.abs(bareBone(new Vector3(0.35, y, 0), 3, shafts).spot.x - 0.3);
  expect(measure(0.75)).toBeLessThan(measure(0.5) * 0.7);
  expect(measure(1)).toBeCloseTo(measure(0.5));
});

it("хвиля вітру від аури котиться туди, куди дивиться заклинач", () => {
  const { stage, show } = openShow(false, true);
  const blow = vi.spyOn(stage.bands, "wind");
  const aura = { ...show, volume: { shape: "sphere", at: [0, 0, 0], size: 9000 } } as unknown as EffectShow;
  stageStep(stage, aura, wind("front", "source", 1, 4, 0.5, LASTS));
  expect(blow.mock.calls.map(([{ turns }]) => turns)).toEqual([Math.PI / 2]);
});
