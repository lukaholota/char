import type { Mesh, ShaderMaterial, Vector3 } from "three";
import { SEE_THROUGH } from "./cloud-edge";

/// Чиї показані речі лишаються, доки стоїть їхня зона.
export type Kept = ReadonlySet<number>;
export const NOTHING_KEPT: Kept = new Set();

/// На цій частці віку вже все розкрилося, а танути ще не почало: тут річ і стоїть.
const HELD_SHARE = 0.4;
/// Бризки й іскри живуть менше й догорають самі.
const SHORTEST_HELD = 1.5;
/// Річ, яку взяли запізно, вертається до сталої частки поволі.
const SETTLE_RATE = 0.5;
/// За стільки зона, яку прибрали, тане; довші хвости вміщаються сюди ж.
export const LEAVE_SECONDS = 2.1;
const VEIL_SECONDS = 1.2;
/// Стояча хмара змінюється мало, тож їй досить рідших кроків.
const HELD_STEPS = 0.7;

type Spot<Name extends string> = readonly [name: Name, component: number];
/// Де запас тримає час народження й тривалість; waits додається до народження, tail — секунди, за які річ зникає в кінці.
export type Life<Name extends string = string> = { born: Spot<Name>; lasts: Spot<Name>; waits?: Spot<Name>; tail?: number };
/// seconds — скільки минуло від минулого кадру; Infinity ставить одразу.
export type Pace = { now: number; seconds: number; leftAt: number | null; isSeeThrough: boolean };

/// Шейдер лічить вік часткою тривалості, тож стоїть те, чия тривалість росте разом із віком.
export function paceLife(bornAt: number, lasts: number, { now, seconds, leftAt }: Pace, tail?: number): number {
  const age = now - bornAt;
  if (age <= 0 || lasts < SHORTEST_HELD) return lasts;
  const life = age / lasts;
  if (leftAt === null) return life <= HELD_SHARE ? lasts : age / Math.max(HELD_SHARE, life - seconds * SETTLE_RATE);
  if (tail) return Math.min(lasts, leftAt + Math.min(tail, LEAVE_SECONDS) - bornAt);
  const left = Math.max(0, leftAt + LEAVE_SECONDS - now);
  return age / Math.min(1, life + (1 - life) * Math.min(1, seconds / Math.max(left + seconds, 1e-6)));
}

type Body = Mesh<never, ShaderMaterial> | Mesh;
const readUniforms = (mesh: Body) => (mesh.material as ShaderMaterial).uniforms;

/// Вільне місце, а коли зайняті всі — найдавніше з тих, що не тримають зону.
export function findPlace(meshes: readonly Body[], next: number, kept: Kept): number {
  const free = meshes.findIndex(({ visible }) => !visible);
  if (free >= 0) return free;
  const turn = meshes.map((_, index) => (next + index) % meshes.length);
  return turn.find((index) => !kept.has(meshes[index].userData.owner)) ?? next;
}

/// Зона пішла за тим, хто її тримає.
export function shiftMeshes(meshes: readonly Body[], owner: number, way: Vector3) {
  for (const mesh of meshes) {
    if (!mesh.visible || mesh.userData.owner !== owner) continue;
    const { uPlace, uBound } = readUniforms(mesh);
    mesh.position.add(way);
    [uPlace, uBound].forEach((spot) => { if (spot) { spot.value.x += way.x; spot.value.y += way.y; spot.value.z += way.z; } });
  }
}

export function paceMeshes(meshes: readonly Body[], owner: number, pace: Pace, tail?: number) {
  for (const mesh of meshes) {
    if (!mesh.visible || mesh.userData.owner !== owner) continue;
    const { uTimes, uMost, uSteps } = readUniforms(mesh);
    uTimes.value.y = paceLife(uTimes.value.x, uTimes.value.y, pace, tail);
    mesh.userData.until = uTimes.value.x + uTimes.value.y;
    mesh.userData.isHeld = pace.leftAt === null;
    if (uSteps) uSteps.value = Math.max(mesh.userData.steps * HELD_STEPS, uSteps.value - pace.seconds * mesh.userData.steps * (1 - HELD_STEPS) / VEIL_SECONDS);
    /// Крізь зону, що не спиняє погляду, видно, хто в ній стоїть; у мить накладання вона ще густа.
    if (uMost && pace.isSeeThrough) uMost.value = Math.max(SEE_THROUGH, uMost.value - pace.seconds * (1 - SEE_THROUGH) / VEIL_SECONDS);
  }
}
