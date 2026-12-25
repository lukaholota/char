import { describe, expect, it } from "vitest";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { findWorldPath, findWorldRoute, type WorldMoveMode } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import type { WorldActorView } from "@/rules/world3d/protocol";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ActorCrew, CrewActor } from "@/components/games/world3d/actors/actor-crew";
import { planMove } from "@/components/games/world3d/session/world-planner";

const space = buildWorldSpace(buildMillWorld().nodes, EMPTY_RUNTIME);
const YARD: Vec3Mm = [-7600, 0, 5000];
const RIVER: Vec3Mm = [3000, -2300, 3000];
const crew = { list: () => [] } as unknown as ActorCrew;
const buildAbility = (feet: Partial<Record<WorldMoveMode, number>> = {}, strength = 10, ownSpeeds: ("climb" | "swim")[] = []) => {
  const all = { walk: 30, climb: 30, swim: 30, jump: 30, fly: 0, ...feet };
  return { strength, ownSpeeds, budgetsMm: { walk: toMm(all.walk), climb: toMm(all.climb), swim: toMm(all.swim), jump: toMm(all.jump), fly: toMm(all.fly) } };
};
const buildTurn = (spentFeet = 0) => ({ key: "hero:1", spentMm: toMm(spentFeet), dashes: 0 });
const buildActor = (at: Vec3Mm, mode = "walk", ability?: WorldActorView["ability"]) => ({ key: "hero:1", person: { name: "Мара", conditions: [], isDown: false }, view: { ability, at, size: "MEDIUM", mode, revision: 1, isFoe: false } }) as unknown as CrewActor;

describe("режим руху в плані", () => {
  it("звичайна дорога — пішки", () => {
    const outcome = planMove(space, crew, buildActor(YARD), [-9000, 0, 7000], null);
    expect(outcome.ok && outcome.move.mode).toBe("walk");
  });

  it("де не пройти пішки — стрибком, і сервер отримає той самий шлях", () => {
    const outcome = planMove(space, crew, buildActor(YARD), RIVER, null);
    if (!outcome.ok) throw new Error(outcome.message);
    expect(outcome.move.mode).toBe("jump");
    expect(outcome.move.plan.isOffGround).toBe(true);
    const again = findWorldPath(space, { from: YARD, goal: outcome.move.goal, body: { radius: 400, height: 1800 }, mode: outcome.move.mode });
    expect(again.ok && again.path.costMm).toBe(outcome.move.path.costMm);
  });

  it("зважає на Силу й власну швидкість лазіння", () => {
    const weak = planMove(space, crew, buildActor(YARD, "walk", buildAbility({}, 3)), RIVER, null);
    expect(weak.ok && weak.move.mode === "jump" && weak.move.path.costMm).not.toBe(11219);
    const [human, spider] = [undefined, buildAbility({}, 10, ["climb"])].map((ability) => planMove(space, crew, buildActor(RIVER, "walk", ability), YARD, null));
    expect(human.ok && spider.ok && spider.move.path.costMm < human.move.path.costMm).toBe(true);
  }, 60_000);

  it("з річки під урвищем вихід є — лізучи", () => {
    const outcome = planMove(space, crew, buildActor(RIVER), YARD, null);
    expect(outcome.ok && outcome.move.mode).toBe("climb");
  });

  it("хто вже в повітрі, летить далі", () => {
    const outcome = planMove(space, crew, buildActor([-7600, 9000, 5000], "fly"), [-7600, 9000, 9000], null);
    expect(outcome.ok && outcome.move.mode).toBe("fly");
  });

  it("завеликому для кімнати тілу каже, що воно затиснуте, а не що дороги немає", () => {
    const giant = buildActor([-1836, 4572, -4473]);
    giant.view.size = "HUGE";
    expect(planMove(space, crew, giant, [-2800, 4572, -4473], null)).toEqual({ ok: false, message: "Тілу тут затісно: вкажіть місце поруч або попросіть майстра переставити" });
    expect(planMove(space, crew, giant, [-2800, 4572, -4473], null, { isMaster: true })).toEqual({ ok: false, message: "Тілу тут затісно: переставте його на вільніше місце" });
  });

  it("недосяжне місце пояснює першим режимом", () => {
    expect(planMove(space, crew, buildActor(YARD), [-7600, 40_000, 5000], null)).toEqual({ ok: false, message: "Тут не стати" });
  });

  it("героя з 0 ПЗ гравець не веде, а майстер переносить", () => {
    const fallen = { ...buildActor(YARD), person: { name: "Мара", conditions: [], isDown: true } } as unknown as CrewActor;
    expect(planMove(space, crew, fallen, [-9000, 0, 7000], null)).toEqual({ ok: false, message: "Мара зараз не може діяти" });
    expect(planMove(space, crew, fallen, [-9000, 0, 7000], null, { isMaster: true }).ok).toBe(true);
  });

  it("орел у свій хід іде 10 футів пішки, а далі летить — на 80", () => {
    const eagle = (at: Vec3Mm, mode = "walk") => buildActor(at, mode, buildAbility({ walk: 10, jump: 10, climb: 10, swim: 10, fly: 80 }));
    const near = planMove(space, crew, eagle(YARD), [-7600, 0, 7000], buildTurn());
    expect(near.ok && near.move.mode).toBe("walk");
    const far = planMove(space, crew, eagle(YARD), [-9500, 0, -9000], buildTurn());
    expect(far.ok && [far.move.mode, far.move.card.isBeyond]).toEqual(["fly", false]);
    const later = planMove(space, crew, eagle([-7600, 9000, 5000], "fly"), [-7600, 9000, 11_000], buildTurn(70));
    expect(later.ok && later.move.card).toMatchObject({ leftMm: toMm(10), isBeyond: true, canStop: true, turns: 2 });
  });

  it("літун із землі злітає туди, куди не дійти, а сівши — знову ходить", () => {
    const wings = buildAbility({ fly: 30 });
    const up = planMove(space, crew, buildActor(YARD, "walk", wings), [-7600, 5000, 5000], null);
    expect(up.ok && up.move.mode).toBe("fly");
    const landed = planMove(space, crew, buildActor([YARD[0], space.findSurfaceNear(YARD, 500)!.y, YARD[2]], "fly", wings), [-9000, 0, 7000], null);
    expect(landed.ok && landed.move.mode).toBe("walk");
  });

  it("режиму з нульовою межею не пропонує", () => {
    const still = planMove(space, crew, buildActor(YARD, "walk", buildAbility({ jump: 0, climb: 0 })), RIVER, null);
    expect(still.ok).toBe(false);
    const grounded = planMove(space, crew, buildActor(YARD, "walk", buildAbility()), [-7600, 5000, 5000], null);
    expect(grounded.ok).toBe(false);
  });

  it("«Ривок» орла подвоює межу польоту, а не ходьби", () => {
    const dashing = buildActor([-7600, 9000, 5000], "fly", buildAbility({ walk: 20, fly: 160 }));
    const outcome = planMove(space, crew, dashing, [-7600, 9000, 11_000], buildTurn(70));
    expect(outcome.ok && outcome.move.card).toMatchObject({ leftMm: toMm(90), isBeyond: false });
  });

  it("гравцеві з нульовою швидкістю пояснює, а майстер поза ходом істоти її рушить", () => {
    const stuck = buildActor(YARD, "walk", buildAbility({ walk: 0, jump: 0, climb: 0, swim: 0 }));
    expect(planMove(space, crew, stuck, [-9000, 0, 7000], null)).toEqual({ ok: false, message: "Зараз не зрушити: швидкість 0" });
    expect(planMove(space, crew, stuck, [-9000, 0, 7000], null, { isMaster: true }).ok).toBe(true);
    expect(planMove(space, crew, stuck, [-9000, 0, 7000], buildTurn(), { isMaster: true }).ok).toBe(false);
    const winged = planMove(space, crew, buildActor(YARD, "walk", buildAbility({ walk: 0, jump: 0, climb: 0, swim: 0, fly: 80 })), [-9000, 0, 7000], null);
    expect(winged.ok && winged.move.mode).toBe("fly");
  });

  it("лежачий бачить подвійну ціну, а риба без ходьби сушею не рушить", () => {
    const [upright, prone] = [false, true].map((isCrawling) => planMove(space, crew, buildActor(YARD, "walk", { ...buildAbility({ jump: 0, climb: 0 }), isCrawling }), [-9000, 0, 7000], buildTurn()));
    if (!upright.ok || !prone.ok) throw new Error("обидва мають дійти");
    expect(prone.move.card.costMm / upright.move.card.costMm).toBeCloseTo(2, 1);
    const fish = buildActor(YARD, "swim", buildAbility({ walk: 0, jump: 0, climb: 0, swim: 40 }, 10, ["swim"]));
    expect(planMove(space, crew, fish, [-9000, 0, 7000], buildTurn()).ok).toBe(false);
  });

  it("крізь недієздатного ворога веде лише за правилами 2024", () => {
    const hall = buildWorldSpace([{ id: "hall", kind: "slab", at: [0, 0, 0], yaw: 0, size: [300, 300, 9000], material: "planks", holes: [] }]);
    const foe = { key: "creature:2", view: { at: [0, 0, 0], size: "MEDIUM", isFoe: true }, person: { conditions: ["unconscious"] } };
    const cross = (ruleset: "RULES_2014" | "RULES_2024") => planMove(hall, { list: () => [foe] } as unknown as ActorCrew, buildActor([0, 0, -4000], "walk", { ...buildAbility({ jump: 0, climb: 0, swim: 0 }), ruleset }), [0, 0, 4000], buildTurn()).ok;
    expect([cross("RULES_2014"), cross("RULES_2024")]).toEqual([false, true]);
  });

  it("веде через точки, а коли руху бракує — надсилає лише пройдені, і сервер прийде туди ж", () => {
    const via: Vec3Mm[] = [[-9000, 0, 6500], [-9000, 0, -4000]];
    const whole = planMove(space, crew, buildActor(YARD), [-7600, 0, -4000], null, { via });
    expect(whole.ok && whole.move.via).toEqual(via);
    const short = planMove(space, crew, buildActor(YARD, "walk", buildAbility({ walk: 20 })), [-7600, 0, -4000], buildTurn(), { via });
    if (!short.ok) throw new Error(short.message);
    expect(short.move.card).toMatchObject({ isBeyond: true, canStop: true });
    expect(short.move.via).toEqual(via.slice(0, 1));
    const again = findWorldRoute(space, { from: YARD, goal: short.move.goal, body: { radius: 400, height: 1800 }, mode: "walk", maxCostMm: toMm(20) }, short.move.via);
    expect(again.ok).toBe(true);
  });
});
