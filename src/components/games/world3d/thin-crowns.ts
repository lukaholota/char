import type { BufferGeometry, Mesh, PerspectiveCamera, Vector3 } from "three";

const LEAF_CORNERS = 6;
/// Черга й номер листка в одному числі: листків у гаю менше за мільйон.
const RANKS = 1e6;
/// Метри до крони в кутовому розмірі оглядової камери: ближче листя повне, далі другої половини немає.
const [FULL_WITHIN, BARE_BEYOND] = [24, 42];
/// Масштаб проєкції оглядової камери, 1/tan(21°): від першої особи те саме дерево дрібніше й рідшає раніше.
const ORBIT_ZOOM = 2.605;

/// Скільки другорядного листя видно: число плавне, тож листки зникають поодинці, а не кроною.
export function findLeafShare(distance: number, zoom: number): number {
  return Math.min(1, Math.max(0, (BARE_BEYOND - (distance * ORBIT_ZOOM) / zoom) / (BARE_BEYOND - FULL_WITHIN)));
}

export const countLeaves = (geometry: BufferGeometry) => geometry.getIndex()!.count / LEAF_CORNERS;

/// Перемішує листя зі сталим порядком: будь-який початок списку вкриває кожну крону рівномірно.
/// Черга листка залежить лише від його дерева, тож правка сусіднього дерева її не змінює.
export function shuffleLeaves(geometry: BufferGeometry, leavesPerTree: number[]) {
  const { array } = geometry.getIndex()!;
  const [before, turns] = [array.slice(), new Float64Array(array.length / LEAF_CORNERS)];
  let first = 0;
  for (const leaves of leavesPerTree) {
    const stride = findStride(leaves);
    for (let turn = 0, leaf = 0; turn < leaves; turn += 1, leaf = (leaf + stride) % leaves) turns[first + leaf] = Math.floor((turn / leaves) * RANKS) * RANKS + first + leaf;
    first += leaves;
  }
  turns.sort().forEach((turn, at) => {
    for (let corner = 0; corner < LEAF_CORNERS; corner += 1) array[at * LEAF_CORNERS + corner] = before[(turn % RANKS) * LEAF_CORNERS + corner];
  });
}

export function thinByDistance(mesh: Mesh) {
  mesh.castShadow = false;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const { boundingBox, drawRange } = mesh.geometry;
    const share = findLeafShare(boundingBox!.distanceToPoint(camera.position as Vector3), (camera as PerspectiveCamera).projectionMatrix.elements[5]);
    drawRange.count = Math.ceil((share * mesh.geometry.getIndex()!.count) / LEAF_CORNERS) * LEAF_CORNERS;
  };
}

/// Крок золотого перетину, взаємно простий із кількістю: обходить кожен листок рівно раз.
function findStride(count: number): number {
  let stride = Math.max(1, Math.round(count * 0.618));
  while (findDivisor(stride, count) !== 1) stride += 1;
  return stride;
}

const findDivisor = (left: number, right: number): number => (right ? findDivisor(right, left % right) : left);
