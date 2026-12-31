import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { EffectCue } from "@/components/games/world3d/effects/effect-cue";
import type { FloatText } from "@/components/games/world3d/staging/float-text";
import { StageShow, type Plan } from "@/components/games/world3d/staging/stage-show";
import { CHEST_SHARE } from "@/components/games/world3d/effects/find-chest";
import type { SpellVolume } from "@/rules/world3d/volumes";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import type { ActName } from "@/components/games/world3d/motion/hero-motion";
import type { Beat } from "@/rules/world3d/combat/beats";
import { listCueSounds } from "@/components/games/world3d/effects/cue-sounds";
import { findCuePresentation, findImpactSeconds } from "@/components/games/world3d/effects/open-effects";

const CUE = { sceneId: 1, from: null, spell: null, volume: null };
const target = { key: { persId: 1 }, outcome: "hit" as const, reaction: "hurt" as const, defense: null, notes: ["Влучання"], tone: "harm" as const };
const makeActor = (key: string, x: number) => ({ key, spot: new Vector3(x, 0, 0), radius: 0.4, figure: { height: 1.7 }, view: { look: null }, person: { isDown: false } });

const prepare = (cue: EffectCue) => ({ windup: findCuePresentation(cue).windupMs / 1000, impact: findImpactSeconds(cue), sounds: listCueSounds(cue) });
const listSteps = (cue: EffectCue) => findCuePresentation(cue).steps.map(({ kind }) => kind);

function showBeat(beat: Partial<Beat>, isFollowUp = false, aimed: Plan["aimed"] = [{ target, actor: makeActor("hero:1", 1.5) } as never], attacker = makeActor("creature:5", 0), isAddedStrike = false) {
  const act = vi.fn(() => 0.5);
  const play = vi.fn((_: EffectCue) => ({ impact: 0.1, end: 1, targetImpacts: {}, cancel: vi.fn() }));
  const playSound = vi.fn((_: { name: string }) => () => undefined);
  const show = vi.fn();
  const context = { effects: { prepare, play, clear: vi.fn() }, sound: { play: playSound }, crew: { act, release: vi.fn(), findContact: () => 0, strike: vi.fn(), find: () => null }, stage: {} } as unknown as WorldContext;
  const plan = {
    beat: { seq: 2, kind: "attack", authorUserId: 1, fromCreatureId: 5, cue: CUE, damageType: "PIERCING", isCritical: false, isConfirmation: false, dice: 1, targets: [target], ...beat },
    attacker, aimed, ruleset: "RULES_2014", isFollowUp, isAddedStrike,
  } as unknown as Plan;
  const stage = new StageShow(context, { show } as unknown as FloatText, plan);
  while (stage.update(0.1));
  return { radius: (act.mock.calls as unknown[][])[0]?.[3], towards: (act.mock.calls as unknown[][])[0]?.[2] as Vector3 | null, acts: act.mock.calls.map(([key, name]: unknown[]) => [key, name]), cue: play.mock.calls[0]?.[0], sounds: playSound.mock.calls.map(([sound]) => sound.name), show };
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

  it("герой знає, наскільки широкий його єдиний ворог, а серед кількох — ні", () => {
    const ogre = { target, actor: { ...makeActor("creature:7", 2.6), radius: 1.5 } } as never;
    expect(showBeat({}, false, [ogre]).radius).toBe(1.5);
    expect(showBeat({}, false, [ogre, ogre]).radius).toBeUndefined();
  });

  it("голою рукою чи самим щитом у піднятий щит герой ступає коротше, зброєю — ні", () => {
    const equip = (key: string, x: number, slots: object | null, facts = {}) => ({ ...makeActor(key, x), view: { look: slots && { slots } }, person: { isDown: false, isFighting: true, ...facts } }) as never;
    const [FIST, SHIELD, SWORD, BOTH] = [{ main: null, off: null }, { main: null, off: "shield" }, { main: "sword", off: null }, { main: "sword", off: "shield" }];
    const findRadius = (mine: object, slots: object | null, facts = {}, reaction = "hurt") => showBeat({}, false, [{ target: { ...target, reaction }, actor: equip("hero:1", 1.5, slots, facts) } as never], equip("hero:2", 0, mine)).radius;
    expect([findRadius(SHIELD, BOTH), findRadius(FIST, BOTH), findRadius(SHIELD, BOTH, { isFighting: false }, "dodge")]).toEqual([1.7, 1.7, 2].map((radius) => expect.closeTo(radius)));
    expect([findRadius(BOTH, BOTH), findRadius(SHIELD, SWORD), findRadius(SHIELD, null), findRadius(SHIELD, BOTH, { isFighting: false }), findRadius(SHIELD, BOTH, { isDown: true })]).toEqual([0.4, 0.4, 0.4, 0.4, 0.4]);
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
    expect([cue, sounds]).toEqual([undefined, ["wound-thud"]]);
    expect(show).toHaveBeenCalledOnce();
  });

  it("кара понад удар зброєю грає свій ефект, а вдруге не замахується", () => {
    const { acts, cue, sounds } = showBeat({ kind: "damage", cue: { ...CUE, spell: "Searing Smite" } }, false, undefined, undefined, true);
    expect(acts).toEqual([["hero:1", "hurt"]]);
    expect(cue?.spell).toBe("searing-smite");
    expect(sounds).not.toContain("wound-thud");
  });

  it("число не випереджає удару ефекту, коли показ зірвався посеред довгого кадру", () => {
    const show = vi.fn();
    const context = { effects: { prepare, play: () => ({ impact: 0.35, end: 1, targetImpacts: {}, cancel: vi.fn() }) }, sound: { play: () => () => undefined }, crew: { act: () => 0, release: vi.fn(), strike: vi.fn(), find: () => null }, stage: {} } as unknown as WorldContext;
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
    const context = { effects: { prepare, play: () => ({ impact: 0.4, end: 1, targetImpacts: {}, cancel: cancelEffect }), clear }, sound: { play: () => cancelSound }, crew: { act: () => 0, release } } as unknown as WorldContext;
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

  it.each([
    ["дробильний промах", {}, "miss", 0.851],
    ["дробильне влучання", {}, "hit", 0],
    ["промах лезом", { damageType: "SLASHING" }, "miss", 0],
    ["промах пострілом", { cue: { ...CUE, isShot: true } }, "miss", 0],
    ["промах чарами", { cue: { ...CUE, spell: "Thorn Whip" } }, "miss", 0],
  ] as const)("%s: приціл щодо цілі", (_, beat, outcome, aside) => {
    const { towards } = showBeat({ damageType: "BLUDGEONING", ...beat }, false, [{ target: { ...target, outcome }, actor: makeActor("hero:1", 1.5) } as never]);
    expect(towards!.distanceTo(chest(1.5).setZ(aside))).toBeLessThan(0.001);
  });

  it.each([
    ["мала", 0.32, 1.5, 0.735],
    ["середня впритул — не далі 50°", 0.4, 0.8, 0.965],
    ["велика", 0.7, 2.25, 1.173],
    ["величезна", 1.3, 3, 1.959],
    ["велетень над головою — не далі 50°", 2, 1, 1.207],
  ])("дробильний промах, %s ціль: приціл минає її край", (_, radius, x, aside) => {
    const actor = { ...makeActor("creature:7", x), radius };
    const towards = showBeat({ damageType: "BLUDGEONING" }, false, [{ target: { ...target, outcome: "miss" }, actor } as never]).towards!;
    expect(towards.x).toBe(x);
    expect(towards.z).toBeCloseTo(aside);
  });

  it("дробильний удар по двох, перший — промах: дивиться на першу ціль, а не повз", () => {
    const missed = { target: { ...target, outcome: "miss" }, actor: makeActor("hero:1", 1.5) } as never;
    expect(showBeat({ damageType: "BLUDGEONING" }, false, [missed, aim(1.5, "hero:2")]).towards).toEqual(chest(1.5));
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

describe("захист від промаху", () => {
  const FRAME = 0.02;
  const GUARD_SECONDS = 0.3;
  const missed = { ...target, outcome: "miss" as const, reaction: "dodge" as const, notes: ["Промах"], tone: "calm" as const };

  /// Коли кожен почав рухатися і коли зʼявилося число; секунди від початку показу.
  function timeShow({ swing, windup, impact, guard = GUARD_SECONDS, beat = {}, aimed = [{ target: missed, actor: makeActor("hero:1", 1.5) }], isFollowUp = false }: { swing: number; windup: number; impact: number; guard?: number; beat?: Partial<Beat>; aimed?: unknown[]; isFollowUp?: boolean }) {
    let seconds = 0;
    const acts: { key: string; act: ActName; at: number }[] = [];
    const floats: number[] = [];
    const context = {
      effects: { prepare: () => ({ windup, impact, sounds: [] }), play: () => ({ impact, end: 1, targetImpacts: {}, cancel: vi.fn() }) }, sound: { play: vi.fn() },
      crew: { act: (key: string, act: ActName) => { acts.push({ key, act, at: seconds }); return swing; }, findContact: () => guard, release: vi.fn(), strike: vi.fn(), find: () => null }, stage: {},
    } as unknown as WorldContext;
    const plan = { beat: { seq: 2, kind: "attack", cue: CUE, damageType: "PIERCING", targets: [missed], ...beat }, attacker: makeActor("creature:5", 0), aimed, ruleset: "RULES_2014", isFollowUp } as unknown as Plan;
    const stage = new StageShow(context, { show: () => floats.push(seconds) } as unknown as FloatText, plan);
    do seconds += FRAME; while (stage.update(FRAME));
    return { reactions: acts.filter(({ key }) => key !== "creature:5"), floats };
  }

  it("блок устигає до дотику клинка, а число лишається в мить дотику", () => {
    const { reactions, floats } = timeShow({ swing: 0.6, windup: 0.1, impact: 0.1 });
    expect(reactions.map(({ act }) => act)).toEqual(["block"]);
    expect(Math.abs(reactions[0].at - (0.6 - GUARD_SECONDS))).toBeLessThan(FRAME * 2.5);
    expect(Math.abs(floats[0] - 0.6)).toBeLessThan(FRAME * 2.5);
  });

  it.each([0.2, GUARD_SECONDS, GUARD_SECONDS + 0.03])("дотик на %s с: захист рушає в тому самому кадрі, що й замах", (swing) => {
    const { reactions } = timeShow({ swing, windup: 0.1, impact: 0.1 });
    expect(reactions).toEqual([{ key: "hero:1", act: "block", at: 0 }]);
  });

  it("від стріли відскакує під її політ, а не під замах лучника", () => {
    const { reactions, floats } = timeShow({ swing: 0.5, windup: 0, impact: 0.7, beat: { cue: { ...CUE, isShot: true } }, aimed: [{ target: missed, actor: makeActor("hero:1", 12) }] });
    expect(reactions.map(({ act }) => act)).toEqual(["dodge"]);
    expect(Math.abs(floats[0] - reactions[0].at - GUARD_SECONDS)).toBeLessThan(FRAME * 2.5);
    expect(reactions[0].at).toBeGreaterThan(0.5);
  });

  it("стріла зблизька летить швидше за ухил: він починається ще до пострілу", () => {
    const { reactions, floats } = timeShow({ swing: 0.9, windup: 0, impact: 0.1, beat: { cue: { ...CUE, isShot: true } }, aimed: [{ target: missed, actor: makeActor("hero:1", 4) }] });
    expect(reactions.map(({ act }) => act)).toEqual(["dodge"]);
    expect(Math.abs(reactions[0].at - (1 - GUARD_SECONDS))).toBeLessThan(FRAME * 2.5);
    expect(Math.abs(floats[0] - 1)).toBeLessThan(FRAME * 2.5);
  });

  it("кожен захисник рухається раз, а влучання здригається в мить дотику", () => {
    const aimed = [{ target: missed, actor: makeActor("hero:1", 1.5) }, { target, actor: makeActor("hero:2", 1.5) }];
    const { reactions, floats } = timeShow({ swing: 0.6, windup: 0.1, impact: 0.1, aimed });
    expect(reactions.map(({ key, act }) => [key, act])).toEqual([["hero:1", "block"], ["hero:2", "hurt"]]);
    expect(reactions[1].at).toBe(floats[1]);
  });

  it("дальня ціль здригається, коли ефект дійшов саме до неї, а не разом із ближньою", () => {
    const hurt = (key: string) => ({ target, actor: makeActor(key, 1.5) });
    const floats: number[] = [];
    let seconds = 0;
    const context = {
      effects: { prepare: () => ({ windup: 0, impact: 0.1, sounds: [] }), play: () => ({ impact: 0.1, end: 1, targetImpacts: { "hero:1": 0.1, "hero:2": 0.5 }, cancel: vi.fn() }) }, sound: { play: vi.fn() },
      crew: { act: () => 0, release: vi.fn(), findContact: () => 0, strike: vi.fn(), find: () => null }, stage: {},
    } as unknown as WorldContext;
    const plan = { beat: { seq: 2, kind: "attack", cue: CUE, damageType: "PIERCING", targets: [target] }, attacker: null, aimed: [hurt("hero:1"), hurt("hero:2")], ruleset: "RULES_2014", isFollowUp: false } as unknown as Plan;
    const stage = new StageShow(context, { show: () => floats.push(seconds) } as unknown as FloatText, plan);
    do seconds += FRAME; while (stage.update(FRAME));
    expect(floats).toHaveLength(2);
    expect(Math.abs(floats[1] - floats[0] - 0.4)).toBeLessThan(FRAME * 1.5);
  });

  it("фігура, що не знає свого часу, захищається в мить дотику", () => {
    const { reactions, floats } = timeShow({ swing: 0.6, windup: 0.1, impact: 0.1, guard: 0 });
    expect(reactions).toHaveLength(1);
    expect(Math.abs(reactions[0].at - floats[0])).toBeLessThan(FRAME * 2.5);
  });
});
