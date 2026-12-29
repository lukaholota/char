import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Group } from "three";
import { LampSwitch } from "@/components/games/world3d/lamp-switch";

const PROGRAMS = 3;

const openSwitch = () => {
  const lamps = { root: new Group(), hasLit: false };
  const seen: boolean[] = [];
  let finishWait = (_error?: Error) => {};
  const wait = vi.fn(() => new Promise<void>((resolve, reject) => { finishWait = (error) => (error ? reject(error) : resolve()); }));
  const list = vi.fn(function* () { for (let step = 0; step < PROGRAMS; step += 1) { seen.push(lamps.root.visible); yield; } });
  const counted: boolean[] = [];
  const [compiled, drawn]: boolean[][] = [[], []];
  const lampSwitch = new LampSwitch(lamps, {
    list, wait, countLights: () => void counted.push(lamps.root.visible),
    compile: async () => void compiled.push(lamps.root.visible), draw: async () => void drawn.push(lamps.root.visible),
  });
  lampSwitch.setAtOnce();
  const run = (frames: number, seconds = 0.016) => { for (let frame = 0; frame < frames; frame += 1) lampSwitch.update(seconds); };
  const settle = async (error?: Error) => { finishWait(error); await new Promise((resolve) => setImmediate(resolve)); };
  return { lamps, lampSwitch, counted, compiled, drawn, seen, wait, list, run, settle };
};

/// Кожен погляд на годинник забирає 10 мс: на порцію припадає рівно один крок.
beforeEach(() => { let now = 0; vi.spyOn(performance, "now").mockImplementation(() => (now += 10)); });
afterEach(() => { vi.restoreAllMocks(); });

describe("шейдери без ламп", () => {
  it("перша лампа: по кроку на кадр збираємо набір зі світлами, а на екрані до останньої програми лишається старий", async () => {
    const { lamps, counted, seen, wait, run, settle } = openSwitch();
    lamps.hasLit = true;
    for (let frame = 0; frame < PROGRAMS; frame += 1) {
      run(1);
      expect(seen).toHaveLength(frame + 1);
      expect(lamps.root.visible).toBe(false);
    }
    expect(seen).toEqual([true, true, true]);
    run(5);
    expect(wait).toHaveBeenCalledOnce();
    expect(lamps.root.visible).toBe(false);
    expect(counted).toEqual([]);
    await settle();
    expect(lamps.root.visible).toBe(true);
    expect(counted).toEqual([true]);
  });

  it("остання погасла: десять секунд темряви поспіль, перш ніж щось збирати", async () => {
    const { lamps, lampSwitch, list, run, settle } = openSwitch();
    await lampSwitch.open();
    lamps.hasLit = true;
    lampSwitch.setAtOnce();
    lamps.hasLit = false;
    run(99, 0.1);
    lamps.hasLit = true;
    run(1, 0.1);
    lamps.hasLit = false;
    run(99, 0.1);
    expect(list).not.toHaveBeenCalled();
    run(10, 0.1);
    expect(list).toHaveBeenCalledOnce();
    expect(lamps.root.visible).toBe(true);
    await settle();
    expect(lamps.root.visible).toBe(false);
  });

  it("вхід у темний світ: обидва набори зібрано, а набір із лампами ще й намальовано, і перший кадр знову темний", async () => {
    const { lamps, lampSwitch, compiled, counted, drawn } = openSwitch();
    await lampSwitch.open();
    expect(compiled).toEqual([false, true]);
    expect(drawn).toEqual([true]);
    expect(lamps.root.visible).toBe(false);
    expect(counted).toEqual([false]);
  });

  it("вхід при світлі: темного набору ніхто не малював, тож згасла лампа його й не вмикає", async () => {
    const { lamps, lampSwitch, compiled, drawn, list, run } = openSwitch();
    lamps.hasLit = true;
    lampSwitch.setAtOnce();
    await lampSwitch.open();
    expect([compiled, drawn]).toEqual([[true], []]);
    lamps.hasLit = false;
    run(300, 0.1);
    expect(list).not.toHaveBeenCalled();
    expect(lamps.root.visible).toBe(true);
  });

  it("лампа погасла, поки збиралися програми: світла не вмикаємо", async () => {
    const { lamps, run, settle } = openSwitch();
    lamps.hasLit = true;
    run(PROGRAMS + 1);
    lamps.hasLit = false;
    await settle();
    expect(lamps.root.visible).toBe(false);
  });

  it("поки збирали, у сцені зʼявилося нове: набір перебираємо ще раз, двічі повідомлене — теж", async () => {
    const { lamps, lampSwitch, list, run, settle } = openSwitch();
    lamps.hasLit = true;
    run(PROGRAMS + 1);
    lampSwitch.refresh();
    lampSwitch.refresh();
    await settle();
    expect(lamps.root.visible).toBe(false);
    run(PROGRAMS + 1);
    expect(list).toHaveBeenCalledTimes(2);
    await settle();
    expect(lamps.root.visible).toBe(true);
  });

  it("чекання зірвалося: лампа однаково світить", async () => {
    const { lamps, run, settle } = openSwitch();
    lamps.hasLit = true;
    run(PROGRAMS + 1);
    await settle(new Error("втрачений контекст"));
    expect(lamps.root.visible).toBe(true);
  });
});
