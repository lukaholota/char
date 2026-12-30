import type { WorldNode, WorldRuntime } from "../nodes";
import { findThingOnRay, listWorldThings, type WorldThing } from "../things";
import type { Vec3Mm } from "../units";

const WAIST_MM = 500;

/// Двері, які відчиняє сам той, хто йде: не на засуві й не таємні.
export const listClosedDoors = (nodes: readonly WorldNode[], runtime: WorldRuntime): WorldThing[] =>
  listWorldThings(nodes, runtime).filter(({ kind, state, isSecret }) => kind === "door" && state === "closed" && !isSecret);

export const openDoors = (runtime: WorldRuntime, doors: readonly Pick<WorldThing, "key">[]): WorldRuntime =>
  doors.length ? { ...runtime, openings: { ...runtime.openings, ...Object.fromEntries(doors.map(({ key }) => [key, "open" as const])) } } : runtime;

export const listCrossedDoors = (doors: readonly WorldThing[], points: readonly Vec3Mm[]): WorldThing[] =>
  doors.filter((door) => points.slice(1).some((to, index) => findThingOnRay([door], lift(points[index]), lift(to)) !== null));

const lift = ([x, y, z]: Vec3Mm): Vec3Mm => [x, y + WAIST_MM, z];
