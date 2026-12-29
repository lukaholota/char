// @vitest-environment jsdom
import { PerspectiveCamera, Vector3, type BufferGeometry } from "three";
import { expect, it } from "vitest";
import { drawRoof } from "@/components/games/world3d/build-roofs";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import type { RoofNode } from "@/rules/world3d/nodes";

const [WIDTH, HEIGHT] = [600, 334];
const EAVE = 2.7;
const EYE_HEIGHT = 1.7;
/// Щілини між ґонтинами по 8 мм справжні: зблизька вони лишають поодинокі точки.
const STRAY_PIXELS = 4;
const SHAPES = [
  ["hip", [9298, 2743, 7774]], ["shed", [6000, 1800, 4000]], ["gable", [8000, 2700, 6000]],
] as const satisfies readonly (readonly [RoofNode["shape"], RoofNode["size"]])[];

const buildRoof = (shape: RoofNode["shape"], size: RoofNode["size"], isLight: boolean) => {
  const writer = new MeshWriter(isLight);
  drawRoof(writer, { id: `r-${shape}`, kind: "roof", at: [0, 0, 0], yaw: 0, size, material: "slate", shape });
  return writer.build()!;
};

function drawMask(geometry: BufferGeometry, eye: Vector3): Uint8Array {
  const camera = new PerspectiveCamera(80, WIDTH / HEIGHT, 0.05, 200);
  camera.position.copy(eye);
  camera.lookAt(0, 0.7, 0);
  camera.updateMatrixWorld();
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const point = new Vector3();
  const points = Array.from({ length: position.count }, (_, at) => {
    const isAhead = point.fromBufferAttribute(position, at).applyMatrix4(camera.matrixWorldInverse).z < -0.05;
    point.applyMatrix4(camera.projectionMatrix);
    return isAhead ? [((point.x + 1) * WIDTH) / 2, ((1 - point.y) * HEIGHT) / 2] : null;
  });
  const mask = new Uint8Array(WIDTH * HEIGHT);
  for (let first = 0; first < (index?.count ?? position.count); first += 3) {
    const corners = [0, 1, 2].map((step) => points[index ? index.getX(first + step) : first + step]);
    if (corners.every((corner) => corner !== null)) fillTriangle(mask, corners as number[][]);
  }
  return mask;
}

function fillTriangle(mask: Uint8Array, corners: number[][]) {
  const rows = corners.map(([, y]) => y);
  for (let y = Math.max(0, Math.ceil(Math.min(...rows))); y <= Math.min(HEIGHT - 1, Math.max(...rows)); y += 1) {
    const crossed = corners.flatMap(([x, top], at) => {
      const [nextX, bottom] = corners[(at + 1) % 3];
      return top === bottom || (top - y) * (bottom - y) > 0 ? [] : [x + ((nextX - x) * (y - top)) / (bottom - top)];
    });
    for (let x = Math.max(0, Math.ceil(Math.min(...crossed))); x <= Math.min(WIDTH - 1, Math.max(...crossed)); x += 1) mask[y * WIDTH + x] = 1;
  }
}

/// Небо навколо даху дістається краю кадру; небо, замкнене всередині обрису, — діра.
function countHoles(mask: Uint8Array): number {
  const queue: number[] = [];
  const spread = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT || mask[y * WIDTH + x]) return;
    mask[y * WIDTH + x] = 1;
    queue.push(x, y);
  };
  for (let x = 0; x < WIDTH; x += 1) { spread(x, 0); spread(x, HEIGHT - 1); }
  for (let y = 0; y < HEIGHT; y += 1) { spread(0, y); spread(WIDTH - 1, y); }
  while (queue.length) {
    const [y, x] = [queue.pop()!, queue.pop()!];
    spread(x + 1, y); spread(x - 1, y); spread(x, y + 1); spread(x, y - 1);
  }
  return mask.reduce((holes, isTaken) => holes + (isTaken ? 0 : 1), 0);
}

const listEyes = ([width, , depth]: RoofNode["size"]) => [-1, -0.5, 0, 0.5, 1].flatMap((side) => {
  const [x, z] = [width / 2000 + 0.6, depth / 2000 + 0.6];
  return [[side * x, z], [side * x, -z], [x, side * z], [-x, side * z]].map(([eyeX, eyeZ]) => new Vector3(eyeX, EYE_HEIGHT - EAVE, eyeZ));
});

it.each(SHAPES.flatMap(([shape, size]) => [[shape, "повний", size], [shape, "полегшений", size]] as const))("крізь схил із землі не видно неба: %s, %s", (shape, detail, size) => {
  const geometry = buildRoof(shape, size, detail === "полегшений");
  expect(Math.max(...listEyes(size).map((eye) => countHoles(drawMask(geometry, eye))))).toBeLessThanOrEqual(STRAY_PIXELS);
}, 30_000);
