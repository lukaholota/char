import { Group, PerspectiveCamera, Scene, Vector3 } from "three";
import { vi } from "vitest";
import type { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import { WorldHands } from "@/components/games/world3d/session/world-hands";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { Picked } from "@/components/games/world3d/session/world-picker";
import type { WorldOrder } from "@/components/games/world3d/session/world-sync";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import type { WorldNewcomer, WorldReply } from "@/rules/world3d/protocol";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { listWorldThings } from "@/rules/world3d/things";
import type { Vec3Mm } from "@/rules/world3d/units";
import { expectStandable } from "../../fixtures/world3d/standing";

/// Руки гравця над двором млина: Мара й Бран ходять, вовк чужий.
export const space = buildWorldSpace(buildMillWorld().nodes, EMPTY_RUNTIME);
export const YARD: Vec3Mm = [-7600, 0, 5000];
export const FAR: Vec3Mm = [-9000, 0, 6750];
const [BRAN, WOLF]: Vec3Mm[] = [[-6400, 0, 5000], [-8300, 0, 2700]];
expectStandable(space, [YARD, FAR, BRAN, WOLF]);
export const UNREACHABLE: Vec3Mm = [-7600, 40_000, 5000];
export const place = ([x, y, z]: Vec3Mm): Vec3Mm => [x, Math.round(space.findSurfaceNear([x, y, z], 500)?.y ?? y), z];
const buildPerson = (key: string, name: string, at: Vec3Mm, canMove = true) => ({
  key, spot: { x: at[0] / 1000, y: at[1] / 1000, z: at[2] / 1000 }, person: { name, conditions: [] as string[], isDown: false, target: key.startsWith("hero") ? { key, persId: Number(key.slice(5)) } : { key } },
  view: { at: place(at), size: "MEDIUM", mode: "walk", revision: 1, isFoe: false, canMove },
});

export function openHands(turn: { key: string; spentMm: number; dashes: number } | null = null, nodes: WorldNode[] | null = null, own: { isDown?: boolean; conditions?: string[] } = {}) {
  const people = [buildPerson("hero:1", "Мара", YARD), buildPerson("hero:2", "Бран", BRAN), buildPerson("creature:9", "Вовк", WOLF, false)];
  for (const { person } of people.slice(0, 2)) Object.assign(person, own);
  type Carried = Exclude<ReturnType<ActorCrew["findCarried"]>, null>;
  let carried: Carried | null = null;
  const carry = (view: Carried["view"] | null) => void (carried = view && ({ view, person: { name: "Новенький" }, figure: { root: new Group(), height: 1.8, update: vi.fn() } } as unknown as Carried));
  const crew = { carry, findCarried: () => carried, list: () => people, find: (key: string | null) => people.find((person) => person.key === key) ?? null, mark: vi.fn(), walkOwn: vi.fn(), walkAhead: vi.fn(() => vi.fn()), findStride: () => null } as unknown as ActorCrew;
  const hud = createWorldHudStore();
  const host = document.createElement("div");
  const overlay = document.createElement("div");
  const orders: WorldOrder[] = [];
  const reply = { value: { ok: true } as unknown as WorldReply };
  const under: { value: Picked[] } = { value: [] };
  const sync = { document: { nodes }, snapshot: { turn, geometryKey: "g", zones: [] }, refresh: async () => {}, order: async (order: WorldOrder) => (orders.push(order), reply.value) };
  const stage = { scene: new Scene(), space: nodes ? buildWorldSpace(nodes) : space, rig: { want: { yaw: 0, target: new Vector3() }, now: { pitch: 0.8 }, camera: new PerspectiveCamera() }, cutaway: { highlight: () => {} }, get walkSpace() { return this.space; } };
  const readNewcomer = vi.fn(async (): Promise<WorldNewcomer> => ({ size: "MEDIUM", look: null }));
  const hands = new WorldHands({
    overlay, isCalm: false, readNewcomer, dressHeroes: () => {}, wake: () => {}, crew, hud, sync, host, stage,
    picker: { pick: () => under.value[0] ?? null, listAll: () => under.value, findGround: () => under.value.find((picked) => picked.kind === "ground")?.at ?? null },
    navigator: { attend: () => {} }, aim: { cast: null, refresh: () => {} },
    findOwnKey: () => "hero:1", listThings: () => listWorldThings(nodes ?? [], EMPTY_RUNTIME), readSize: () => ({ width: 800, height: 600 }),
  } as unknown as ConstructorParameters<typeof WorldHands>[0]);
  const tap = (picked: Picked | Picked[], isAdditive = false) => {
    under.value = [picked].flat();
    hands.tap({ x: 0, y: 0, isAdditive });
  };
  return { crew, readNewcomer, hands, host, hud, orders, overlay, people, reply, stage, sync, tap, under };
}
export const toGround = (at: Vec3Mm) => ({ kind: "ground", at: place(at) }) as Picked;
export const toActor = (key: string) => ({ kind: "actor", key }) as Picked;
