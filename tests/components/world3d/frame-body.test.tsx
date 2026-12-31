// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { WorldNavigator } from "@/components/games/world3d/session/world-navigator";
import { findActorBody } from "@/rules/world3d/actor-body";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { CreatureSize } from "@/rules/world3d/protocol";

type Wall = { left: number; top: number; width: number; height: number };
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PANEL: Wall = { left: 1080, top: 0, width: 360, height: 900 };
const SHEET: Wall = { left: 0, top: 500, width: 390, height: 344 };
const FIELD: WorldNode = { id: "f", kind: "slab", at: [0, 0, 0], yaw: 0, size: [120_000, 300, 120_000], material: "planks", holes: [] };
const SIZES = ["TINY", "MEDIUM", "LARGE", "HUGE", "GARGANTUAN"] as const satisfies readonly CreatureSize[];

beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined }));
afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); });

const buildBox = ({ left, top, width, height }: Wall) => {
  const box = document.createElement("div");
  box.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;
  return box;
};

function openScreen(size: CreatureSize, { width, height } = DESKTOP, walls: Wall[] = [], tall?: number) {
  const overlay = buildBox({ left: 0, top: 0, width, height });
  Object.defineProperties(overlay, { clientWidth: { value: width }, clientHeight: { value: height } });
  const room = document.createElement("div");
  room.append(overlay, ...walls.map((wall) => Object.assign(buildBox(wall), { className: "wall" })));
  room.querySelectorAll(".wall").forEach((wall) => wall.setAttribute("data-hud", ""));
  document.body.append(room);
  const rig = new CameraRig();
  rig.resize(width / height);
  const creature = { key: "npc:1", spot: new Vector3(5, 0.15, -3), yaw: 0, walk: null, view: { size }, figure: tall ? { height: tall } : null, person: { conditions: [] } };
  const crew = { listLeaders: () => [], hiddenKey: null, list: () => [creature], find: (key: string | null) => (key === creature.key ? creature : null) };
  const stage = { rig, nodes: [FIELD], space: buildWorldSpace([FIELD], EMPTY_RUNTIME), world: { ground: readGround([FIELD]), isUnderground: false }, cutaway: { isWhole: false, findHallAt: () => null } };
  const navigator = new WorldNavigator({ stage, crew, overlay, storageKey: "погляд", onMode: () => {}, onLevel: () => {} } as unknown as ConstructorParameters<typeof WorldNavigator>[0]);
  const settle = () => {
    for (let at = 0; at < 240; at += 1) {
      navigator.update(1 / 60, { turn: 0, right: 0, back: 0 });
      rig.update(1 / 60);
    }
    rig.camera.updateMatrixWorld();
  };
  const body = findActorBody(size);
  const seen = () => {
    const [reach, top] = [body.radius / 1000, Math.max(tall ?? 0, body.height / 1000)];
    const dots = [0, top].flatMap((y) => [[-reach, -reach], [reach, -reach], [-reach, reach], [reach, reach]].map(([x, z]) => new Vector3(x, y, z).add(creature.spot).project(rig.camera)));
    const [xs, ys] = [dots.map(({ x }) => ((x + 1) / 2) * width), dots.map(({ y }) => ((1 - y) / 2) * height)];
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  const focus = () => { navigator.goToActor(creature.key); settle(); return seen(); };
  return { rig, navigator, settle, focus, creature };
}

describe.each(SIZES)("перевестися на %s з найближчого погляду", (size) => {
  it.each([
    ["стіл", DESKTOP, [], { left: 0, right: 1440, top: 0, bottom: 900 }],
    ["стіл з панеллю праворуч", DESKTOP, [PANEL], { left: 0, right: 1080, top: 0, bottom: 900 }],
    ["телефон", PHONE, [], { left: 0, right: 390, top: 0, bottom: 844 }],
    ["телефон з карткою знизу", PHONE, [SHEET], { left: 0, right: 390, top: 0, bottom: 500 }],
  ] as const)("%s: видно цілком, посеред вільного місця, не ширше за 62 % його висоти", (_, screen, walls, free) => {
    const table = openScreen(size, screen, [...walls]);
    table.rig.look({ distance: 3.2, pitch: 0.3, target: new Vector3(5, 2, -3) }, true);
    const box = table.focus();
    expect(box.left).toBeGreaterThan(free.left);
    expect(box.right).toBeLessThan(free.right);
    expect(box.top).toBeGreaterThan(free.top);
    expect(box.bottom).toBeLessThan(free.bottom);
    const [spareX, spareY] = [Math.abs(box.left + box.right - free.left - free.right) / 2, Math.abs(box.top + box.bottom - free.top - free.bottom) / 2];
    expect(spareX).toBeLessThan((free.right - free.left) * 0.06);
    expect(spareY).toBeLessThan((free.bottom - free.top) * 0.2);
    const share = (box.bottom - box.top) / (free.bottom - free.top);
    expect(share).toBeLessThan(0.62);
    if (size !== "TINY" && screen === DESKTOP) expect(share).toBeGreaterThan(0.3);
  });
});

it("вища за свою клітинку постать теж уміщається", () => {
  const table = openScreen("LARGE", DESKTOP, [], 5.4);
  table.rig.look({ distance: 3.2 }, true);
  expect(table.focus().top).toBeGreaterThan(0);
});

it.each([-0.9, 0.262, 1.48])("нахил %f повертає у звичні межі", (pitch) => {
  const table = openScreen("MEDIUM");
  table.navigator.turn(0, pitch - table.rig.arm.pitch);
  table.focus();
  expect(table.rig.arm.pitch).toBeGreaterThan(0.3);
  expect(table.rig.arm.pitch).toBeLessThan(1.1);
});

it("«Згори» лишається «Згори», а вміщає й велетня", () => {
  const table = openScreen("GARGANTUAN");
  table.navigator.setMode("top", null);
  table.rig.look({ distance: 3.2 }, true);
  const box = table.focus();
  expect(table.navigator.mode).toBe("top");
  expect(table.rig.arm.pitch).toBeCloseTo(1.484, 3);
  expect(box.top).toBeGreaterThan(0);
});

it("повторне натискання нічого не зсуває, а обраний гравцем нахил лишається", () => {
  const table = openScreen("MEDIUM");
  table.navigator.turn(0, 0.95 - table.rig.arm.pitch);
  table.focus();
  const { pitch, distance } = table.rig.arm;
  table.focus();
  table.focus();
  expect(table.rig.arm.pitch).toBeCloseTo(pitch, 3);
  expect(table.rig.arm.distance).toBeCloseTo(distance, 3);
});
