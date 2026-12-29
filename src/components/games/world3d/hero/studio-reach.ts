import { Vector3, type Box3, type PerspectiveCamera } from "three";
import type { HeroPose } from "@/rules/world3d/heroes/items";
import type { ActName } from "../motion/hero-motion";
import type { HeroCarry } from "./tailored-carry";
import type { TailoredHero } from "./tailored-hero";

const STEP = 1 / 20;
const SETTLE_STEPS = 8;
const LONGEST_SECONDS = 4;
/// Точки, ближчі одна до одної за клітинку, межі не змінюють.
const CELL = 0.05;
/// Тіло довкола суглобів, маківка над суглобом голови.
const FLESH = 0.13;
/// Скільки кадру може зайняти рух: решта — повітря довкола.
const ROOM = 0.9;
const STILL_AIR = new Vector3();

type ActStage = { ghost: Pick<TailoredHero, "hold" | "play" | "update" | "motion" | "rig" | "root">; carry: Pick<HeroCarry, "placeModels">; boxes: ReadonlyMap<string, Box3>; pose: HeroPose; act: ActName; lookAt: Vector3 | null };

/// Програє дію героєм, якого ніхто не малює, і повертає всі місця, де побували тіло й речі; null — рухів дій ще немає.
export function measureAct({ ghost, carry, boxes, pose, act, lookAt }: ActStage): Vector3[] | null {
  const spot = new Vector3();
  const step = () => ghost.update({ spot, yaw: 0, speed: 0, lookAt }, STILL_AIR, STEP);
  ghost.hold(pose);
  for (let at = 0; at < SETTLE_STEPS; at += 1) step();
  ghost.play(act);
  if (!ghost.motion.isActing) return null;
  const marks = new Map<string, Vector3>();
  const mark = (point: Vector3) => marks.set([point.x, point.y, point.z].map((value) => Math.round(value / CELL)).join(), point);
  for (let passed = 0; passed < LONGEST_SECONDS && (ghost.motion.isActing || ghost.root.position.z > CELL); passed += STEP) {
    step();
    const { matrixWorld } = ghost.root;
    ghost.rig.spots.forEach((joint) => mark(joint.clone().applyMatrix4(matrixWorld)));
    const facts = ghost.motion.handsFacts;
    carry.placeModels(facts.isArmed ? "armed" : pose, facts).forEach((place, name) => {
      const box = boxes.get(name);
      if (box) listCorners(box).forEach((corner) => mark(corner.applyMatrix4(place).applyMatrix4(matrixWorld)));
    });
  }
  return [...marks.values()];
}

/// Найменша відстань, з якої всі точки в кадрі: whole — коли погляд лишається на target, distance — коли його підняти на rise.
export function findFit(points: readonly Vector3[], target: Vector3, { yaw, pitch }: { yaw: number; pitch: number }, { fov, aspect }: Pick<PerspectiveCamera, "fov" | "aspect">) {
  const back = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), up = back.clone().cross(right);
  const slope = Math.tan((fov * Math.PI) / 360) * ROOM;
  let [wide, top, low] = [0, 0, 0];
  for (const point of points) {
    const way = point.clone().sub(target), near = way.dot(back), rise = way.dot(up);
    wide = Math.max(wide, near + (Math.abs(way.dot(right)) + FLESH) / (slope * aspect));
    top = Math.max(top, near + (rise + FLESH) / slope);
    low = Math.max(low, near + (FLESH - rise) / slope);
  }
  return { whole: Math.max(wide, top, low), distance: Math.max(wide, (top + low) / 2), rise: (slope * (top - low)) / 2 / Math.cos(pitch) };
}

const listCorners = ({ min, max }: Box3) => [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))));
