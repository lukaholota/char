import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { EffectCue } from "@/components/games/world3d/effects/effect-cue";
import type { FloatText } from "@/components/games/world3d/staging/float-text";
import { StageShow, type Plan } from "@/components/games/world3d/staging/stage-show";
import { CHEST_SHARE } from "@/components/games/world3d/effects/find-chest";
import type { SpellVolume } from "@/rules/world3d/volumes";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import type { Beat } from "@/rules/world3d/combat/beats";
import { listCueSounds } from "@/components/games/world3d/effects/cue-sounds";
import { findCuePresentation } from "@/components/games/world3d/effects/open-effects";

const CUE = { sceneId: 1, from: null, spell: null, volume: null };
const target = { key: { persId: 1 }, outcome: "hit" as const, reaction: "hurt" as const, notes: ["Влучання"], tone: "harm" as const };
const makeActor = (key: string, x: number) => ({ key, spot: new Vector3(x, 0, 0), radius: 0.4, figure: { height: 1.7 }, person: { isDown: false } });

const prepare = (cue: EffectCue) => ({ windup: findCuePresentation(cue).windupMs / 1000, sounds: listCueSounds(cue) });
const listSteps = (cue: EffectCue) => findCuePresentation(cue).steps.map(({ kind }) => kind);

function showBeat(beat: Partial<Beat>, isFollowUp = false, aimed: Plan["aimed"] = [{ target, actor: makeActor("hero:1", 1.5) } as never]) {
  const act = vi.fn(() => 0.5);
  const play = vi.fn((_: EffectCue) => ({ impact: 0.1, end: 1, cancel: vi.fn() }));
  const playSound = vi.fn((_: { name: string }) => () => undefined);
  const show = vi.fn();
  const context = { effects: { prepare, play, clear: vi.fn() }, sound: { play: playSound }, crew: { act, release: vi.fn() } } as unknown as WorldContext;
  const plan = {
    beat: { seq: 2, kind: "attack", authorUserId: 1, fromCreatureId: 5, cue: CUE, damageType: "PIERCING", isCritical: false, isConfirmation: false, dice: 1, targets: [target], ...beat },
    attacker: makeActor("creature:5", 0), aimed, ruleset: "RULES_2014", isFollowUp,
  } as unknown as Plan;
  const stage = new StageShow(context, { show } as unknown as FloatText, plan);
  while (stage.update(0.1));
  return { towards: (act.mock.calls as unknown[][])[0]?.[2] as Vector3 | null, acts: act.mock.calls.map(([key, name]: unknown[]) => [key, name]), cue: play.mock.calls[0]?.[0], sounds: playSound.mock.calls.map(([sound]) => sound.name), show };
}

describe("показ удару", () => {
  it("постріл упритул летить, а не рубає", () => {
    const { acts, cue, sounds } = showBeat({ cue: { ...CUE, isShot: true } });
    expect(acts[0]).toEqual(["creature:5", "shoot"]);
    expect(listSteps(cue)).toContain("flight");
    expect(sounds).not.toContain("blade-swing");
  });

  it("метальна зброя в межах досяжності лишається ударом", () => {
    const { acts, cue, sounds } = showBeat({});
    expect(acts).toEqual([["creature:5", "cut"], ["hero:1", "hurt"]]);
    expect(listSteps(cue)).not.toContain("flight");
    expect(sounds).toContain("blade-swing");
  });

  it("заклинання без кидка: жест і показ на самому заклиначеві, без удару", () => {
    const { acts, cue, show } = showBeat({ kind: "cast", damageType: null, targets: [], cue: { ...CUE, spell: "Shield" } }, false, []);
    expect(acts).toEqual([["creature:5", "cast"]]);
    expect(cue).toMatchObject({ spell: "shield", targets: [{ key: "creature:5", outcome: null }] });
    expect(cue.to).toEqual(cue.from);
    expect(show).not.toHaveBeenCalled();
  });

  it("шкода після показаного удару не замахується вдруге", () => {
    const { acts, cue, sounds, show } = showBeat({ kind: "damage" }, true);
    expect(acts).toEqual([["hero:1", "hurt"]]);
    expect([cue, sounds]).toEqual([undefined, []]);
    expect(show).toHaveBeenCalledOnce();
  });

  it("число не випереджає удару ефекту, коли показ зірвався посеред довгого кадру", () => {
    const show = vi.fn();
    const context = { effects: { prepare, play: () => ({ impact: 0.35, end: 1, cancel: vi.fn() }) }, sound: { play: () => () => undefined }, crew: { act: () => 0, release: vi.fn() } } as unknown as WorldContext;
    const plan = { beat: { seq: 2, kind: "attack", cue: CUE, damageType: "PIERCING", targets: [target] }, attacker: makeActor("creature:5", 0), aimed: [{ target, actor: makeActor("hero:1", 1.5) }], ruleset: "RULES_2014", isFollowUp: false } as unknown as Plan;
    const stage = new StageShow(context, { show } as unknown as FloatText, plan);
    stage.update(0.1);
    let effectSeconds = 0;
    while (!show.mock.calls.length) {
      stage.update(0.1);
      effectSeconds += 0.1;
    }
    expect(effectSeconds).toBeGreaterThanOrEqual(0.35);
  });

  it("скасований показ забирає лише свій слід і свої звуки", () => {
    const [cancelEffect, cancelSound, clear, release] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const context = { effects: { prepare, play: () => ({ impact: 0.4, end: 1, cancel: cancelEffect }), clear }, sound: { play: () => cancelSound }, crew: { act: () => 0, release } } as unknown as WorldContext;
    const plan = { beat: { seq: 2, kind: "attack", cue: CUE, damageType: "PIERCING", targets: [target] }, attacker: makeActor("creature:5", 0), aimed: [{ target, actor: makeActor("hero:1", 1.5) }], ruleset: "RULES_2014", isFollowUp: false } as unknown as Plan;
    const stage = new StageShow(context, { show: vi.fn() } as unknown as FloatText, plan);
    stage.update(0.1);
    stage.cancel();
    expect(cancelEffect).toHaveBeenCalledOnce();
    expect(cancelSound.mock.calls.length).toBeGreaterThan(1);
    expect(clear).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledWith("hero:1");
    expect(stage.update(0.1)).toBe(false);
  });
});

describe("куди повертається той, хто бʼє", () => {
  const chest = (x: number) => new Vector3(x, 1.7 * CHEST_SHARE, 0);
  const aim = (x: number, key = "hero:1") => ({ target, actor: makeActor(key, x) }) as never;
  const zone = (volume: Partial<SpellVolume>) => ({ ...CUE, spell: "Fireball", volume: { sizeFeet: 20, ...volume } as SpellVolume });
  const caster: SpellVolume["origin"] = [0, 1224, 0];

  it.each([
    ["зброя", {}, [aim(1.5)], 1.5],
    ["постріл", { cue: { ...CUE, isShot: true } }, [aim(12)], 12],
    ["лікування іншого", { kind: "heal" as const, cue: { ...CUE, spell: "Cure Wounds" } }, [aim(-1.4)], -1.4],
    ["кілька цілей — перша", { cue: { ...CUE, spell: "Magic Missile" } }, [aim(-6), aim(7, "hero:2")], -6],
  ])("%s: на груди цілі", (_, beat, aimed, x) => {
    expect(showBeat(beat, false, aimed).towards).toEqual(chest(x));
  });

  it("куля здалеку: на місце вибуху", () => {
    expect(showBeat({ cue: zone({ shape: "sphere", origin: [9000, 0, 3000] }) }).towards).toEqual(new Vector3(9, 0, 3));
  });

  it.each([["конус", "cone"], ["лінія", "line"], ["куб", "cube"]] as const)("%s: уздовж осі, а не на першу ціль чи північ", (_, shape) => {
    const { towards } = showBeat({ cue: zone({ shape, origin: caster, yaw: -90, pitch: -20 }) });
    expect(towards!.x).toBeLessThan(-1);
    expect(towards!.z).toBeCloseTo(0);
  });

  it("стіна: на її середину, а не на перший кінець", () => {
    const { towards } = showBeat({ kind: "cast", targets: [], cue: zone({ shape: "wall", origin: [4000, 0, -3000], points: [[4000, 0, -3000], [4000, 0, 5000]], heightFeet: 10 }) }, false, []);
    expect([towards!.x, towards!.z]).toEqual([4, 1]);
  });

  it.each([
    ["куля довкола себе", { cue: zone({ shape: "sphere", origin: [30, 0, -20] }) }, [aim(3)]],
    ["стовп довкола себе", { cue: zone({ shape: "cylinder", origin: [0, 0, 0], heightFeet: 40 }) }, [aim(3)]],
    ["чари на себе", { kind: "cast" as const, targets: [], cue: { ...CUE, spell: "Shield" } }, []],
    ["ціль, якої глядач не бачить", { cue: { ...CUE, spell: "Magic Missile" } }, []],
  ])("%s: не крутиться", (_, beat, aimed) => {
    const { acts, towards } = showBeat(beat, false, aimed);
    expect(acts[0][0]).toBe("creature:5");
    expect(towards).toBeNull();
  });
});
