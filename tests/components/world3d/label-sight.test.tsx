// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LabelSight, type SeenBody } from "@/components/games/world3d/actors/label-sight";
import type { WorldStage } from "@/components/games/world3d/world-stage";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const stand = (key: string, y = 0): SeenBody => ({ key, spot: new Vector3(0, y, 0), radius: 0.4, height: 1.8 });

/// Стіна за 5 м від фігури закриває все нижче `wall` метрів на її місці; `near` — перешкода впритул до тіла.
function openSight(bodies: SeenBody[], wall = 0) {
  type Point = readonly number[];
  const scene: { wall: number; near: boolean; skip: (from: Point, to: Point) => Point } = { wall, near: false, skip: (from) => from };
  const findRayHit = vi.fn((from: Point, to: readonly number[]) => (from[2] < 5000 ? null : scene.near ? { share: 0.98 } : to[1] < scene.wall * 1000 ? { share: 0.5 } : null));
  const stage = { space: { findRayHit }, cutaway: { findTopLimit: () => null }, rock: { skip: (from: Point, to: Point) => scene.skip(from, to) }, world: { ground: {} }, rig: { camera: { position: new Vector3(0, 5, 10) }, now: { target: new Vector3(0, 0.9, 0) } } };
  const onChange = vi.fn();
  return { scene, findRayHit, onChange, sight: new LabelSight(stage as unknown as WorldStage, () => bodies, onChange) };
}

it("табличку ховає лише стіна, що закрила й груди, і голову", () => {
  const ogre = stand("ogre");
  expect(openSight([ogre], 3).sight.isCovered(ogre)).toBe(true);
  expect(openSight([ogre], 1.4).sight.isCovered(ogre)).toBe(false);
  expect(openSight([ogre], 0).sight.isCovered(ogre)).toBe(false);
});

it("скеля, зрізана в кадрі, імені не ховає, а сам зріз — ховає", () => {
  const ogre = stand("ogre");
  const { sight, scene } = openSight([ogre], 3);
  scene.skip = () => [0, 2000, 1000];
  expect(sight.isCovered(ogre)).toBe(false);
  const other = openSight([ogre]);
  other.scene.skip = (_, to) => to;
  expect(other.sight.isCovered(ogre)).toBe(true);
});

it("те, що впритул до тіла, — підлога під ним чи його власна шафа — не ховає", () => {
  const ogre = stand("ogre");
  const { sight, scene } = openSight([ogre]);
  scene.near = true;
  expect(sight.isCovered(ogre)).toBe(false);
});

it("одна інша відповідь нічого не міняє, дві поспіль — міняють", () => {
  const ogre = stand("ogre");
  const { sight, scene, onChange } = openSight([ogre]);
  sight.isCovered(ogre);
  sight.noticeFrame();
  for (let step = 0; step < 20; step += 1) {
    scene.wall = step % 2 ? 0 : 3;
    sight.noticeFrame();
    vi.advanceTimersByTime(50);
  }
  scene.wall = 3;
  sight.noticeFrame();
  vi.advanceTimersByTime(200);
  expect(onChange).toHaveBeenCalledOnce();
  expect(sight.isCovered(ogre)).toBe(true);
});

it("десятеро перевіряються по черзі, а без нових кадрів перевірка спиняється", () => {
  const bodies = Array.from({ length: 10 }, (_, at) => stand(`c${at}`));
  const { sight, findRayHit } = openSight(bodies);
  bodies.forEach((body) => sight.isCovered(body));
  findRayHit.mockClear();
  sight.noticeFrame();
  vi.advanceTimersByTime(50);
  expect(findRayHit.mock.calls.length).toBeLessThanOrEqual(6);
  vi.advanceTimersByTime(5000);
  expect(vi.getTimerCount()).toBe(0);
  expect(new Set(findRayHit.mock.calls.map(([, to]) => to)).size).toBeGreaterThanOrEqual(20);
});

it("після закриття світу не лишається жодного таймера", () => {
  const { sight } = openSight([stand("ogre")]);
  sight.noticeFrame();
  sight.dispose();
  expect(vi.getTimerCount()).toBe(0);
});

it("каже, на якому поверсі шукати закритого, а сходинку не рахує", () => {
  const { sight } = openSight([]);
  expect([stand("up", 5), stand("step", 1.2), stand("down", -3)].map((body) => sight.findLevel(body))).toEqual(["above", null, "below"]);
});

it("стіна лише по груди ховає ноги, але не імʼя", () => {
  const ogre = stand("ogre");
  expect(openSight([ogre], 1.4).sight.hasHiddenFeet(ogre)).toBe(true);
  expect(openSight([ogre], 0).sight.hasHiddenFeet(ogre)).toBe(false);
});
