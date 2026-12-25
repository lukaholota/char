import { describe, expect, it } from "vitest";
import { EMPTY_RUNTIME, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { findThingOnRay, isThingInReach, listWorldThings } from "@/rules/world3d/things";
import type { Vec3Mm } from "@/rules/world3d/units";

const { nodes } = buildMillWorld();
const DOOR = "mill-south:main";
const list = (runtime: Partial<WorldRuntime> = {}, from: readonly WorldNode[] = nodes) => listWorldThings(from, { ...EMPTY_RUNTIME, ...runtime });
const find = (key: string, runtime: Partial<WorldRuntime> = {}) => list(runtime).find((thing) => thing.key === key)!;
const across = (at: Vec3Mm, dx = 0, height = 1000): [Vec3Mm, Vec3Mm] => [[at[0] + dx, at[1] + height, at[2] + 3000], [at[0] + dx, at[1] + height, at[2] - 3000]];

describe("предмети світу", () => {
  it("знаходить двері, вікна, ляди та всі вісім світильників без арок", () => {
    const kinds = new Set(list().map((thing) => thing.kind));
    expect(kinds).toEqual(new Set(["door", "window", "hatch", "light"]));
    expect(list().filter((thing) => thing.kind === "light")).toHaveLength(8);
    expect(new Set(list().map((thing) => thing.key)).size).toBe(list().length);
  });

  it("стан під час гри важливіший за початковий", () => {
    expect(find(DOOR, { openings: { [DOOR]: "open" } }).state).toBe("open");
    expect(find(DOOR, { openings: { [DOOR]: "barred" } }).state).toBe("barred");
    const light = list().find((thing) => thing.kind === "light")!;
    expect(find(light.key, { lights: { [light.key]: "off" } }).state).toBe("off");
  });

  it("зачинені двері ловлять промінь усією площею, а відчинені — лише рамкою", () => {
    const closed = find(DOOR, { openings: { [DOOR]: "closed" } });
    const opened = { ...closed, state: "open" as const };
    expect(findThingOnRay([closed], ...across(closed.at))?.thing.key).toBe(DOOR);
    expect(findThingOnRay([opened], ...across(closed.at))).toBeNull();
    expect(findThingOnRay([opened], ...across(closed.at, closed.width / 2 - 40))?.thing.key).toBe(DOOR);
    expect(findThingOnRay([closed], ...across(closed.at, closed.width))).toBeNull();
    expect(findThingOnRay([closed], ...across(closed.at, 0, closed.height + 100))).toBeNull();
  });

  it("не торкається того, що сховане розрізом, і бере найближче", () => {
    const door = find(DOOR, { openings: { [DOOR]: "closed" } });
    const farther = { ...door, key: "far", at: [door.at[0], door.at[1], door.at[2] - 900] as Vec3Mm };
    expect(findThingOnRay([farther, door], ...across(door.at))?.thing.key).toBe(DOOR);
    expect(findThingOnRay([door], ...across(door.at), () => door.at[1] + 200)).toBeNull();
  });

  it("межу видимого питає за ключем: полотно зачинених дверей видно й тоді, коли стіну зрізано", () => {
    const wall = { ...find(DOOR), key: "wall", at: [0, 0, 0] as Vec3Mm };
    const isLeafShown = (key: string) => (key === DOOR ? Infinity : -Infinity);
    expect(findThingOnRay([find(DOOR, { openings: { [DOOR]: "closed" } })], ...across(find(DOOR).at), isLeafShown)?.thing.key).toBe(DOOR);
    expect(findThingOnRay([wall], ...across(wall.at), isLeafShown)).toBeNull();
  });

  it("ляду видно згори, світильник — поруч із полум'ям", () => {
    const hatch = { ...list().find((thing) => thing.kind === "hatch")!, state: "closed" as const };
    const down = (dx: number): [Vec3Mm, Vec3Mm] => [[hatch.at[0] + dx, hatch.at[1] + 2000, hatch.at[2]], [hatch.at[0] + dx, hatch.at[1] - 2000, hatch.at[2]]];
    expect(findThingOnRay([hatch], ...down(0))?.thing.kind).toBe("hatch");
    expect(findThingOnRay([{ ...hatch, state: "open" }], ...down(0))).toBeNull();
    expect(findThingOnRay([hatch], ...down(hatch.width))).toBeNull();
    expect(findThingOnRay([hatch], [hatch.at[0], hatch.at[1] + 500, hatch.at[2]], [hatch.at[0] + 900, hatch.at[1] + 500, hatch.at[2]])).toBeNull();
    const light = list().find((thing) => thing.kind === "light")!;
    expect(findThingOnRay([light], ...across(light.at, 0, 0))?.thing.key).toBe(light.key);
    expect(findThingOnRay([light], ...across(light.at, 2000, 0))).toBeNull();
    expect(findThingOnRay([light], light.at, light.at)?.share).toBe(0);
  });

  it("досяжність — рука героя, а не поверх нижче", () => {
    const door = find(DOOR);
    expect(isThingInReach(door, [door.at[0], door.at[1], door.at[2] + 2500])).toBe(true);
    expect(isThingInReach(door, [door.at[0], door.at[1], door.at[2] + 9000])).toBe(false);
    expect(isThingInReach(door, [door.at[0], door.at[1] - 4000, door.at[2]])).toBe(false);
    expect(isThingInReach({ kind: "light", at: [0, 0, 0], width: 5000 }, [2700, 0, 0])).toBe(false);
  });

  it("таємне позначено лише доти, доки гравці його не бачать", () => {
    const secretKeys = (runtime: Partial<WorldRuntime> = {}) => list(runtime, hidden).filter((thing) => thing.isSecret).map((thing) => thing.key).sort();
    const picked = [find(DOOR).nodeId, list().find(({ kind }) => kind === "hatch")!.key, list().find(({ kind }) => kind === "light")!.key];
    const [wall, hatch, light] = picked;
    const hidden = nodes.filter(({ id }) => picked.includes(id)).map((node): WorldNode =>
      node.kind === "wall" ? { ...node, openings: node.openings.map((opening) => (`${node.id}:${opening.id}` === DOOR ? { ...opening, isSecret: true as const } : opening)) } : { ...node, isSecret: true });
    expect(wall).toBe("mill-south");
    expect(secretKeys()).toEqual([DOOR, hatch, light].sort());
    expect(secretKeys({ revealed: [DOOR, hatch!, light!] })).toEqual([]);
    expect(secretKeys({ openings: { [DOOR]: "open", [hatch!]: "open" } })).toEqual([light]);
    expect(secretKeys({ openings: { [DOOR]: "closed" } })).toContain(DOOR);
  });
});
