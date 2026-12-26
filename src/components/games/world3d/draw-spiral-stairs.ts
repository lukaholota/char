import type { StairsNode } from "@/rules/world3d/nodes";
import { buildSpiral, findWedgeBase, SPIRAL_LANDING_MM, SPIRAL_TREAD_MM, type SpiralStairs } from "@/rules/world3d/spiral";
import { toRadians, type Vec3Mm } from "@/rules/world3d/units";
import { isWooden, M, varyTint } from "./build-structures";
import { createDice, hashText, type MeshWriter } from "./mesh-writer";

const RAIL_HEIGHT = 0.95;
/// Нижчі сходинки відкриті з боку: на них ступають і збоку.
const RAIL_FROM_STEP = 2;

/// Ті самі клини, стовп і площадка, що й у правилах: нога стоїть там, де сходинку видно.
export function drawSpiralStairs(writer: MeshWriter, node: StairsNode) {
  const spiral = buildSpiral(node);
  const dice = createDice(hashText(node.id));
  for (const { yaw, top } of spiral.steps) {
    writer.use({ layer: node.material, tint: varyTint(dice) });
    writer.at(0, 0, 0, () => drawWedge(writer, spiral.radius, Math.max(0, top - SPIRAL_TREAD_MM) * M, top * M), toRadians(yaw));
  }
  const { center: [x, top, z], width, depth, yaw } = spiral.landing;
  writer.use({ layer: node.material, tint: varyTint(dice) });
  writer.at(x * M, (top - SPIRAL_LANDING_MM / 2) * M, z * M, () => writer.box([0, 0, 0], [width * M, SPIRAL_LANDING_MM * M, depth * M]), toRadians(yaw));
  const [post, newel] = [spiral.post * M, top * M + RAIL_HEIGHT];
  writer.use({ layer: isWooden(node.material) ? "darkwood" : node.material });
  writer.lathe([[post, 0], [post, newel], [post * 0.6, newel + 0.05], [0, newel + 0.05]], 10);
  if (node.rail) drawSpiralRail(writer, spiral);
}

function drawWedge(writer: MeshWriter, radius: number, bottom: number, top: number) {
  const { outer, depth } = findWedgeBase(radius);
  const [x, z] = [outer * M, depth * M];
  writer.triangle([0, top, 0], [-x, top, z], [x, top, z]);
  writer.triangle([0, bottom, 0], [x, bottom, z], [-x, bottom, z]);
  writer.quad([-x, bottom, z], [x, bottom, z], [x, top, z], [-x, top, z]);
  writer.quad([x, bottom, z], [0, bottom, 0], [0, top, 0], [x, top, z]);
  writer.quad([0, bottom, 0], [-x, bottom, z], [-x, top, z], [0, top, 0]);
}

function drawSpiralRail(writer: MeshWriter, { steps, radius }: SpiralStairs) {
  const reach = (radius - 40) * M;
  const posts = steps.slice(RAIL_FROM_STEP).map(({ yaw, top }): Vec3Mm => [Math.sin(toRadians(yaw)) * reach, top * M, Math.cos(toRadians(yaw)) * reach]);
  writer.use({ layer: "darkwood" });
  posts.forEach(([x, y, z], index) => {
    writer.box([x, y + RAIL_HEIGHT / 2, z], [0.045, RAIL_HEIGHT, 0.045], 0);
    const next = posts[index + 1];
    if (next) writer.beam([x, y + RAIL_HEIGHT, z], [next[0], next[1] + RAIL_HEIGHT, next[2]], 0.08, 0.08);
  });
}
