// @vitest-environment jsdom
import { Box3, type BufferGeometry, Color, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, Scene, Vector3 } from "three";
import { beforeEach, expect, it, vi } from "vitest";

const arrivals = vi.hoisted((): ((portrait: unknown) => void)[] => []);
vi.mock("@/components/games/world3d/actors/portrait-image", async (original) => ({ ...await original<object>(), paintPortrait: () => new Promise((resolve) => arrivals.push(resolve)) }));

import { PortraitFigure } from "@/components/games/world3d/actors/portrait-figure";
import { PLINTH_HEIGHT, PortraitYard } from "@/components/games/world3d/actors/portrait-yard";
import type { PersonTone } from "@/components/games/world3d/actors/people";

const MEDIUM = { radius: 640, height: 1800 }, LARGE = { radius: 1300, height: 3000 };
const CAMERA = new Vector3(0, 2, 20);
const SOLID = { width: 8, height: 16, alpha: new Uint8Array(128).fill(255) };
const buildPortrait = (cut: "figure" | "token" = "figure") => ({ canvas: document.createElement("canvas"), cut, grid: SOLID, aspect: 0.5 });

beforeEach(() => void (arrivals.length = 0));

function openYard() {
  const scene = new Scene(), yard = new PortraitYard({} as never);
  scene.add(yard);
  const stand = (x: number, { body = MEDIUM, tone = "foe" as PersonTone } = {}) => {
    const figure = new PortraitFigure({} as never, { name: "Вовк", imageUrl: null, tone }, body, false, yard);
    scene.add(figure.root);
    step(figure, x);
    return figure;
  };
  const step = (figure: PortraitFigure, x: number, seconds = 0) => figure.update({ spot: new Vector3(x, 0, 0), yaw: 0, speed: 0, camera: CAMERA, cameraPitch: 0 } as never, new Vector3(), seconds);
  /// Те, що справді малюється: видимий меш із живим матеріалом.
  const listDrawn = () => {
    scene.updateMatrixWorld();
    const drawn: Mesh[] = [];
    scene.traverseVisible((one) => { if (one instanceof Mesh && one.layers.mask && !Array.isArray(one.material)) drawn.push(one); });
    return drawn;
  };
  const listBatches = () => listDrawn().filter((one): one is InstancedMesh => one instanceof InstancedMesh);
  return { scene, yard, stand, step, listDrawn, listBatches };
}
const findBody = (figure: PortraitFigure) => figure.root.children[0].children.find((one): one is Mesh<BufferGeometry, MeshStandardMaterial> => one instanceof Mesh && !Array.isArray(one.material))!;
const readSpots = (batch: InstancedMesh) => Array.from({ length: batch.count }, (_, at) => Math.round(batch.instanceMatrix.array[at * 16 + 12]));

it("двадцять фігурок одного розміру — два пакети підставок і двадцять постатей, інший розмір додає ще два", () => {
  const { stand, listDrawn, listBatches } = openYard();
  for (let x = 0; x < 20; x += 1) stand(x);
  expect(listDrawn()).toHaveLength(22);
  for (const batch of listBatches()) expect(readSpots(batch)).toEqual(Array.from({ length: 20 }, (_, x) => x));
  stand(30, { body: LARGE });
  expect(listBatches()).toHaveLength(4);
});

it("тінь кидають лише підставка й постать", () => {
  const { stand, listDrawn } = openYard();
  stand(0);
  const casting = listDrawn().filter((one) => one.castShadow);
  expect(casting).toHaveLength(2);
  expect(casting.every((one) => (one.material as MeshStandardMaterial).metalness === 0)).toBe(true);
});

it("метал кожної підставки лишається кольору її сторони", () => {
  const { stand, listBatches } = openYard();
  stand(0, { tone: "foe" });
  stand(1, { tone: "ally" });
  for (const batch of listBatches().filter(({ material }) => (material as MeshStandardMaterial).metalness > 0)) {
    const colors = [0, 1].map((at) => { const color = new Color(); batch.getColorAt(at, color); return `#${color.getHexString()}`; });
    expect(colors).toEqual(["#a5564a", "#8fa7a0"]);
  }
});

it("схована фігурка й частина під пеленою не малюються, а після повернення — знову на місці", () => {
  const { stand, listBatches } = openYard();
  const [first] = [stand(0), stand(5)];
  first.root.visible = false;
  expect(listBatches().map(readSpots)).toEqual(Array(2).fill([5]));
  first.root.visible = true;
  first.root.traverse((one) => one.layers.disableAll());
  expect(listBatches().map(readSpots)).toEqual(Array(2).fill([5]));
  first.root.traverse((one) => one.layers.set(0));
  expect(listBatches().map(readSpots)).toEqual(Array(2).fill([0, 5]));
});

it("рух і падіння доходять до пакета того самого кадру", () => {
  const { stand, step, listBatches } = openYard();
  const figure = stand(0);
  const readUp = () => listBatches()[0].instanceMatrix.array[5];
  expect(readUp()).toBeCloseTo(1);
  figure.setDown(true, true);
  step(figure, 7);
  expect(readUp()).toBeCloseTo(Math.cos(1.42));
  expect(readSpots(listBatches()[0])).toEqual([7]);
});

it("портрет, що приїхав пізніше, міняє вміст тих самих форми й картинки; прибраної фігурки не чіпає", async () => {
  const { stand } = openYard();
  const [figure, gone] = [stand(0), stand(1)];
  const [body, goneBody] = [figure, gone].map(findBody);
  const { geometry, material: { map } } = body, goneCorners = goneBody.geometry.attributes.position.count;
  gone.dispose();
  const portrait = buildPortrait();
  arrivals[0](portrait);
  arrivals[1](buildPortrait());
  await Promise.resolve().then(() => undefined);
  expect([body.geometry, body.material.map]).toEqual([geometry, map]);
  expect(map!.image).toBe(portrait.canvas);
  expect(geometry.attributes.position.count).toBe(SOLID.alpha.length * 2);
  expect(goneBody.geometry.attributes.position.count).toBe(goneCorners);
});

it("постать стоїть ногами на підставці на зріст істоти, а жетон без обрису — нижчий за неї", async () => {
  const { stand, step } = openYard();
  const [whole, token] = [stand(0), stand(5)];
  arrivals[0](buildPortrait());
  arrivals[1](buildPortrait("token"));
  await Promise.resolve().then(() => undefined);
  step(whole, 0);
  const box = new Box3().setFromObject(findBody(whole));
  expect(box.min.y).toBeCloseTo(PLINTH_HEIGHT, 1);
  expect(box.max.y / whole.height).toBeGreaterThan(0.92);
  expect(box.max.y).toBeLessThanOrEqual(whole.height);
  expect(whole.height).toBeGreaterThan(1.6);
  expect(token.height).toBeLessThan(whole.height * 0.8);
});

it("остання фігурка розміру звільняє його форми, а сцена лишається без пакетів", () => {
  const { scene, stand, listDrawn, yard } = openYard();
  const [first, second] = [stand(0), stand(1)];
  const freed = new Set<object>();
  const geometries = new Set(listDrawn().map(({ geometry }) => geometry));
  geometries.forEach((geometry) => geometry.addEventListener("dispose", () => freed.add(geometry)));
  first.dispose();
  expect(freed.size).toBe(1);
  second.dispose();
  expect(freed.size).toBe(4);
  expect(yard.children).toHaveLength(0);
  const own: Object3D[] = scene.children.filter((one) => one !== yard);
  expect(own).toHaveLength(0);
});

it("фігурка, що пішла, швидко випрямляється з уклону, а удар на ходу доводить", () => {
  const { stand } = openYard();
  const lean = (act: "bow" | "slash", speed: number, seconds: number) => {
    const figure = stand(0);
    const move = (pace: number, time: number) => figure.update({ spot: new Vector3(), yaw: 0, speed: pace, camera: CAMERA, cameraPitch: 0 } as never, new Vector3(), time);
    figure.play(act);
    move(0, 0.2);
    for (let passed = 0; passed < seconds; passed += 0.05) move(speed, 0.05);
    return figure.root.children[0].rotation.x;
  };
  expect(lean("bow", 0, 0.3)).toBeGreaterThan(0.3);
  expect(lean("bow", 1.4, 0.3)).toBe(0);
  expect(lean("slash", 1.4, 0.15)).toBeCloseTo(lean("slash", 0, 0.15));
  expect(lean("slash", 1.4, 0.15)).toBeGreaterThan(0.1);
});
