import { listClearSpans, type Mason } from "./build-masonry";
import { branch, isFramed, isStonework, layBlock, layRow, pickRock } from "./dress-wall";
import { mixTint } from "./mesh-writer";
import { isLogWall, type RoomRow } from "./wall-site";

const M = 0.001;
const DOOR_GAP = 0.12;

/// Бік стіни в кімнаті: унизу камінь чи дошка закриває стик із підлогою.
export function dressRoom(site: Mason, row: RoomRow) {
  const mason = { ...site, openSides: [] };
  for (const floor of row.floors) layFloorEdge(branch(mason, `edge${row.side}${floor || ""}`), row, floor * M);
}

/// Каміння вздовж підлоги лежить уривками: суцільний рівний ряд читався б плінтусом із крамниці.
function layFloorEdge(mason: Mason, { side, from, to }: RoomRow, floor: number) {
  const { writer, node, dice } = mason;
  const [z, yaw] = [(side * node.size[2] * M) / 2, side > 0 ? 0 : Math.PI];
  for (const [left, right] of listClearSpans(node.openings.filter(({ sill, height }) => (sill + height) * M > floor), from * M, to * M, floor + 0.3, DOOR_GAP)) {
    if (isStonework(node) && !isFramed(node)) {
      layRow(dice, left, right, [0.24, 0.62], (x, wide) => {
        if (dice.roll() < 0.24) return;
        layBlock(mason, { x, y: floor - 0.03, z, yaw, wide, high: dice.between(0.12, 0.27), proud: dice.between(0.045, 0.085), shade: 1.08 });
        if (dice.roll() > 0.3) return;
        pickRock(mason, 0.1);
        const size = dice.between(0.07, 0.15);
        writer.boulder([x, floor + size * 0.2, z + side * dice.between(0.14, 0.42)], [size * 1.3, size * 0.7, size], dice, 1, true);
      });
    } else if (!isFramed(node)) {
      layRow(dice, left, right, [1.4, 2.6], (x, wide) => {
        writer.use({ layer: "darkwood", tint: mixTint([1.15, 1.08, 1], dice.between(0.8, 1.08)) });
        writer.box([x, floor + 0.07, z + side * (isLogWall(node) ? 0.03 : 0.015)], [wide - 0.012, 0.17 + dice.between(-0.02, 0.02), isLogWall(node) ? 0.1 : 0.05], 0.012);
      });
    }
  }
}
