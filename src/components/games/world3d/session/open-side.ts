import { Vector3 } from "three";
import type { Vec3Mm } from "@/rules/world3d/units";
import { findGroundNormal, type Ground } from "../build-terrain";
import { CameraRig, type Outlook } from "../camera-rig";
import { RockCut } from "../rock-cut";
import type { WorldNode } from "@/rules/world3d/nodes";

/// Більше зрізаної скелі в кадрі — і від печери лишається темна смуга.
const MOST_ROCK = 0.15;
const TURN = Math.PI / 6;
const TURNS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];
const [COLUMNS, ROWS] = [10, 8];
const [REACH, STEP] = [60, 0.5];
/// Крутіше за це — вже стіна, а не підлога.
const FLATTEST_WALL = 0.8;

type Cave = { nodes: readonly WorldNode[]; ground: Ground; aspect: number };

/// Бажаний бік, якщо зріз скелі там не заважає; інакше той, з якого видно найбільше підлоги печери.
export function findOpenYaw(cave: Cave, at: Vec3Mm, outlook: Outlook): number {
  const rig = new CameraRig();
  rig.resize(cave.aspect);
  const rock = new RockCut();
  rock.show(cave.nodes, true);
  const sides: { yaw: number; rock: number; floor: number }[] = [];
  for (const turn of TURNS) {
    const yaw = outlook.yaw + turn * TURN;
    rig.look({ ...outlook, yaw }, true);
    rig.update(0);
    rock.update(at, rig.camera.position, cave.ground, false);
    const side = { yaw, ...measureSide(rig, rock, cave.ground) };
    if (turn === 0 && side.rock <= MOST_ROCK) return yaw;
    sides.push(side);
  }
  const open = sides.filter((side) => side.rock <= MOST_ROCK);
  return open.length ? open.reduce((best, side) => (side.floor > best.floor ? side : best)).yaw : sides.reduce((best, side) => (side.rock < best.rock ? side : best)).yaw;
}

/// Частки кадру, які займають зрізана скеля й видима підлога.
function measureSide({ camera }: CameraRig, cut: RockCut, ground: Ground): { rock: number; floor: number } {
  const from = toMm(camera.position);
  let [rock, floor] = [0, 0];
  for (let column = 0; column < COLUMNS; column++) {
    for (let row = 0; row < ROWS; row++) {
      const way = new Vector3(((column + 0.5) / COLUMNS) * 2 - 1, ((row + 0.5) / ROWS) * 2 - 1, 0.5).unproject(camera).sub(camera.position).setLength(REACH);
      const to = toMm(way.add(camera.position));
      const start = cut.skip(from, to, ground);
      if (start === to) rock++;
      else if (isFloorAhead(start, to, ground)) floor++;
    }
  }
  return { rock: rock / (COLUMNS * ROWS), floor: floor / (COLUMNS * ROWS) };
}

function isFloorAhead(from: Vec3Mm, to: Vec3Mm, ground: Ground): boolean {
  const point = new Vector3(...from).divideScalar(1000);
  const way = new Vector3(...to).divideScalar(1000).sub(point);
  const steps = Math.ceil(way.length() / STEP);
  way.divideScalar(steps);
  for (let step = 0; step < steps; step++, point.add(way)) {
    if ((ground.findHeight(point.x, point.z) ?? -Infinity) >= point.y) return findGroundNormal(ground, point.x, point.z)[1] >= FLATTEST_WALL;
  }
  return false;
}

const toMm = ({ x, y, z }: Vector3): Vec3Mm => [x * 1000, y * 1000, z * 1000];
