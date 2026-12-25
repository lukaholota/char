import type { BridgeNode } from "@/rules/world3d/nodes";
import { findBridgeHeight } from "@/rules/world3d/solids";
import { M, varyTint } from "./build-structures";
import { createDice, hashText, WHITE, type MeshWriter } from "./mesh-writer";

/// Верх камʼяних перил над настилом: за ним розтин ховає героя на мосту.
export const STONE_RAIL_MM = 900;

export function drawBridge(writer: MeshWriter, node: BridgeNode) {
  const [width, thickness, length] = node.size.map((size) => size * M);
  const heightAt = (z: number) => findBridgeHeight(node, z / M) * M;
  if (node.style === "stone") return drawStoneBridge(writer, node, width, thickness, length, heightAt);
  const dice = createDice(hashText(node.id));
  const boards = Math.round(length / 0.24);
  for (let index = 0; index < boards; index += 1) {
    const z = -length / 2 + (length * (index + 0.5)) / boards;
    writer.use({ layer: "planks", tint: varyTint(dice, 0.22) });
    writer.at(dice.between(-0.03, 0.03), heightAt(z) - 0.03, z, () => writer.box([0, 0, 0], [width - dice.between(0, 0.1), 0.055, length / boards - 0.02], 0.01), dice.between(-0.03, 0.03), Math.atan2(heightAt(z - 0.05) - heightAt(z + 0.05), 0.1));
  }
  const points = (x: number, lift: number, sag = 0) => Array.from({ length: 17 }, (_, index) => { const z = -length / 2 + (length * index) / 16; return [x, heightAt(z) + lift - sag * (1 - (index / 8 - 1) ** 2), z] as const; });
  const isRope = node.style === "rope";
  for (const side of [-1, 1]) {
    writer.use({ layer: isRope ? "wool" : "darkwood", tint: isRope ? [0.62, 0.5, 0.33] : WHITE });
    writer.tube(points(side * (width / 2 - 0.06), -0.08), [isRope ? 0.035 : 0.07], 6);
    writer.tube(points(side * (width / 2), 0.98, isRope ? 0.12 : 0), [isRope ? 0.026 : 0.045], 6);
    if (isRope) writer.tube(points(side * (width / 2), 0.5, 0.1), [0.016], 5);
    for (let index = 0; index <= 12; index += 1) {
      const z = -length / 2 + (length * index) / 12;
      const lift = 0.98 - (isRope ? 0.12 * (1 - (index / 6 - 1) ** 2) : 0);
      writer.tube([[side * (width / 2 - 0.04), heightAt(z) - 0.08, z], [side * (width / 2), heightAt(z) + lift, z]], [isRope ? 0.012 : 0.035], 5);
    }
    writer.use({ layer: "darkwood" });
    for (const end of [-1, 1]) writer.box([side * (width / 2 + 0.03), heightAt((end * length) / 2) + 0.4, end * (length / 2 - 0.08)], [0.14, 1.5, 0.14], 0.02);
  }
}

function drawStoneBridge(writer: MeshWriter, node: BridgeNode, width: number, thickness: number, length: number, heightAt: (z: number) => number) {
  const dice = createDice(hashText(node.id));
  const steps = 28;
  const reach = length * 0.36;
  const bottomAt = (z: number) => (Math.abs(z) < reach ? heightAt(z) - thickness * 0.8 - 2.6 * (1 - Math.sqrt(1 - (z / reach) ** 2)) : -5.2);
  const findArchPoint = (step: number) => {
    const turn = (step / 11.5) * 1.5;
    const z = Math.sin(turn) * reach;
    return { y: heightAt(z) - thickness * 0.8 - 2.6 * (1 - Math.cos(turn)), z };
  };
  const points = Array.from({ length: steps + 1 }, (_, index) => -length / 2 + (length * index) / steps);
  writer.use({ layer: "cobble" });
  for (let index = 0; index < steps; index += 1) {
    const [a, b] = [points[index], points[index + 1]];
    writer.quad([-width / 2, heightAt(a), a], [-width / 2, heightAt(b), b], [width / 2, heightAt(b), b], [width / 2, heightAt(a), a]);
  }
  writer.use({ layer: "fieldstone" });
  for (let index = 0; index < steps; index += 1) {
    const [a, b] = [points[index], points[index + 1]];
    for (const side of [-1, 1]) {
      const x = side * (width / 2 + 0.16);
      const face: [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]] = [[x, bottomAt(a), a], [x, bottomAt(b), b], [x, heightAt(b) + 0.05, b], [x, heightAt(a) + 0.05, a]];
      if (side > 0) writer.quad(face[1], face[0], face[3], face[2]);
      else writer.quad(...face);
    }
    writer.quad([width / 2 + 0.16, bottomAt(a), a], [width / 2 + 0.16, bottomAt(b), b], [-width / 2 - 0.16, bottomAt(b), b], [-width / 2 - 0.16, bottomAt(a), a]);
  }
  for (const side of [-1, 1]) {
    for (let index = 0; index < 30; index += 1) {
      const z = -length / 2 + (length * (index + 0.5)) / 30;
      const tilt = Math.atan2(heightAt(z - 0.1) - heightAt(z + 0.1), 0.2);
      writer.use({ layer: "ashlar", tint: varyTint(dice, 0.22) });
      writer.at(side * (width / 2 - 0.02), heightAt(z) + 0.36, z, () => writer.box([0, 0, 0], [0.34, dice.between(0.7, 0.78), length / 30 - 0.012], 0.035), 0, tilt);
      writer.at(side * (width / 2 - 0.02), heightAt(z) + 0.8, z, () => writer.box([0, 0, 0], [0.46, 0.16, length / 30 - 0.02], 0.035), 0, tilt);
    }
    for (let index = 0; index < 23; index += 1) {
      const [from, to] = [findArchPoint(index - 11.5), findArchPoint(index - 10.5)];
      const [rise, run] = [to.y - from.y, to.z - from.z];
      const chord = Math.hypot(rise, run);
      const tall = index === 11 ? 0.66 : 0.46;
      writer.use({ layer: "ashlar", tint: varyTint(dice, 0.16) });
      writer.at(side * (width / 2 + 0.17), (from.y + to.y) / 2 + (run / chord) * tall * 0.46, (from.z + to.z) / 2 - (rise / chord) * tall * 0.46, () => writer.box([0, 0, 0], [0.14, tall, chord - 0.015], 0.03), 0, Math.atan2(-rise, run));
    }
  }
}
