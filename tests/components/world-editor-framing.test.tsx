import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";
import { fitBetweenPanels } from "@/components/games/world3d/editor/framing";

const ROOM = { width: 9.144, depth: 7.62, height: 3 };

it.each([
  ["1440×860 з боковими панелями", { width: 1440, height: 700 }, { left: 180, top: 70, width: 920, height: 620 }, 42],
  ["390 px зі згорнутою панеллю", { width: 390, height: 640 }, { left: 8, top: 70, width: 374, height: 440 }, 54],
])("кімната 30×25 футів стає в просвіт: %s", (_, screen, area, fov) => {
  for (const yaw of [0.6, 2.4, -1.2]) for (const pitch of [0.6, 0.82, 1.5]) {
    const { target, distance } = fitBetweenPanels([4, 0, -6], 7, { yaw, pitch, fov, screen, area });
    const camera = new PerspectiveCamera(fov, screen.width / screen.height, 0.1, 400);
    const flat = Math.cos(pitch) * distance;
    camera.position.set(target[0] + Math.sin(yaw) * flat, target[1] + Math.sin(pitch) * distance, target[2] + Math.cos(yaw) * flat);
    camera.lookAt(...target);
    camera.updateMatrixWorld();
    for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) for (const y of [0, ROOM.height]) {
      const spot = new Vector3(4 + x * ROOM.width, y, -6 + z * ROOM.depth).project(camera);
      const [left, top] = [((spot.x + 1) / 2) * screen.width, ((1 - spot.y) / 2) * screen.height];
      expect(left).toBeGreaterThanOrEqual(area.left);
      expect(left).toBeLessThanOrEqual(area.left + area.width);
      expect(top).toBeGreaterThanOrEqual(area.top);
      expect(top).toBeLessThanOrEqual(area.top + area.height);
    }
  }
});
