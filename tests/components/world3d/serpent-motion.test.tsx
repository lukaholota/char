import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { MathUtils, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { CreatureFacts } from "@/components/games/world3d/creatures/creature-pack";
import { CreatureRig } from "@/components/games/world3d/creatures/creature-rig";
import { SerpentMotion } from "@/components/games/world3d/creatures/serpent-motion";

const FRAME = 1 / 60;
const findStep = (_x: number, _y: number, z: number) => (z > 1 ? 0.17 : 0);

function readSnake(): CreatureFacts {
  const pack = gunzipSync(readFileSync("public/world3d/creatures/snake.bin"));
  return JSON.parse(pack.subarray(4, 4 + pack.readUInt32LE(0)).toString("utf8"));
}

const findStairs = (_x: number, _y: number, z: number) => Math.max(0, Math.floor((z - 1) / 0.32) + 1) * 0.18;

function wakeSnake(findGround = findStep) {
  const rig = new CreatureRig(readSnake());
  const motion = new SerpentMotion(rig, 1, findGround, 0.3);
  const nodes = [...[...rig.facts.neck].reverse(), ...rig.facts.spine, ...rig.facts.tail].map(rig.find);
  const bearing = { spot: new Vector3(), yaw: 0, lookAt: null, isAlert: false };
  let sharpest = 0;
  const live = (seconds: number, speed: number) => {
    for (let time = 0; time < seconds; time += FRAME) {
      bearing.spot.z += speed * FRAME;
      motion.update(bearing, FRAME);
      const ways = nodes.slice(1).map((node, at) => rig.spots[node].clone().sub(rig.spots[nodes[at]]));
      ways.slice(1).forEach((way, at) => { sharpest = Math.max(sharpest, MathUtils.radToDeg(way.angleTo(ways[at]))); });
    }
  };
  return { rig, motion, nodes, live, readSharpest: () => sharpest };
}

const findSpread = ({ rig, nodes }: ReturnType<typeof wakeSnake>) => Math.max(...nodes.flatMap((a) => nodes.map((b) => rig.spots[a].distanceTo(rig.spots[b]))));

describe("тіло змії", () => {
  it("у спокої лежить кільцем, а в дорозі витягується хвилею", () => {
    const snake = wakeSnake();
    snake.live(3, 0);
    const resting = findSpread(snake);
    snake.live(3, 0.8);
    expect(resting).toBeLessThan(findSpread(snake) * 0.7);
  });

  it("ні згортання, ні хід через сходинку, ні кидок, ні смерть не ламають тіла й не розтягують кісток", () => {
    const snake = wakeSnake();
    snake.live(2, 0);
    snake.live(3, 0.8);
    snake.motion.play("slash");
    snake.live(2, 0);
    snake.motion.play("hurt");
    snake.live(1, 0);
    snake.motion.play("fall");
    snake.live(3, 0);
    expect(snake.readSharpest()).toBeLessThan(42);
    const { rig, nodes } = snake;
    nodes.slice(1).forEach((node, at) => {
      const rest = rig.rest[node].distanceTo(rig.rest[nodes[at]]);
      expect(Math.abs(rig.spots[node].distanceTo(rig.spots[nodes[at]]) / rest - 1)).toBeLessThan(0.12);
    });
  });

  it("на сходах тіло перетікає через край, а не стрибає", () => {
    const { rig, motion, nodes } = wakeSnake(findStairs);
    const bearing = { spot: new Vector3(), yaw: 0, lookAt: null, isAlert: false };
    let [farthest, sharpest] = [0, 0];
    let before: Vector3[] = [];
    for (let time = 0; time < 7; time += FRAME) {
      bearing.spot.z += 0.6 * FRAME;
      bearing.spot.y = findStairs(0, 0, bearing.spot.z);
      motion.update(bearing, FRAME);
      const spots = nodes.map((node) => rig.spots[node].clone().add(bearing.spot));
      if (time > 2) farthest = Math.max(farthest, ...spots.map((spot, at) => spot.distanceTo(before[at])));
      spots.slice(2).forEach((spot, at) => { sharpest = Math.max(sharpest, spot.clone().sub(spots[at + 1]).angleTo(spots[at + 1].clone().sub(spots[at]))); });
      before = spots;
    }
    expect(farthest).toBeLessThan(0.1);
    expect(MathUtils.radToDeg(sharpest)).toBeLessThan(42);
  });
});
