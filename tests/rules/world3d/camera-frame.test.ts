import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findAimHeight, findBodyFrame, type Lens } from "@/rules/world3d/camera-frame";

const DESKTOP: Lens = { fov: 42, aspect: 1.7, free: { width: 1, height: 1 } };
const PHONE: Lens = { fov: 54, aspect: 0.5, free: { width: 1, height: 0.6 } };
const SIZES = ["TINY", "SMALL", "MEDIUM", "LARGE", "HUGE", "GARGANTUAN"] as const;
const readBody = (size: (typeof SIZES)[number]) => {
  const { radius, height } = findActorBody(size);
  return { radius: radius / 1000, height: height / 1000 };
};

/// Частка кадру, яку насправді займає циліндр тіла.
function measureBody({ radius, height }: { radius: number; height: number }, { pitch, distance }: { pitch: number; distance: number }, { fov, aspect }: Lens) {
  const camera = new PerspectiveCamera(fov, aspect, 0.1, 500);
  const aim = findAimHeight(height);
  camera.position.set(0, aim + Math.sin(pitch) * distance, Math.cos(pitch) * distance);
  camera.lookAt(0, aim, 0);
  camera.updateMatrixWorld();
  const corners = [0, height].flatMap((y) => Array.from({ length: 16 }, (_, turn) => new Vector3(Math.cos((turn * Math.PI) / 8) * radius, y, Math.sin((turn * Math.PI) / 8) * radius).project(camera)));
  const read = (side: "x" | "y") => corners.map((corner) => corner[side]);
  return { width: (Math.max(...read("x")) - Math.min(...read("x"))) / 2, height: (Math.max(...read("y")) - Math.min(...read("y"))) / 2, edge: Math.max(...read("y").map(Math.abs)) };
}

describe("кадр на істоту", () => {
  it.each(SIZES)("%s: з найближчої відстані видно цілком, від маківки до ступнів", (size) => {
    for (const lens of [DESKTOP, PHONE]) {
      const body = readBody(size);
      const frame = findBodyFrame(body, { pitch: 1.4, distance: 3.2 }, lens);
      const seen = measureBody(body, frame, lens);
      expect(seen.height / lens.free.height).toBeLessThan(0.6);
      expect(seen.width / lens.free.width).toBeLessThan(1);
      expect(seen.edge).toBeLessThan(0.7);
      if (size !== "TINY" && lens === DESKTOP) expect(seen.height).toBeGreaterThan(0.33);
      expect(frame.pitch).toBeGreaterThan(0.3);
      expect(frame.pitch).toBeLessThan(1.1);
    }
  });

  it("обраний у межах нахил лишає, прямовисний і лежачий вирівнює", () => {
    const body = readBody("MEDIUM");
    expect(findBodyFrame(body, { pitch: 0.7, distance: 24 }, DESKTOP).pitch).toBe(0.7);
    for (const pitch of [-0.5, 0.26, 1.48]) expect(findBodyFrame(body, { pitch, distance: 24 }, DESKTOP).pitch).toBeCloseTo(0.759, 2);
  });

  it("здалеку підводить на звичні 15 м, а ближчий кадр, де все вміщається, не чіпає", () => {
    expect(findBodyFrame(readBody("MEDIUM"), { pitch: 0.7, distance: 60 }, DESKTOP).distance).toBe(15);
    expect(findBodyFrame(readBody("MEDIUM"), { pitch: 0.7, distance: 9 }, DESKTOP).distance).toBe(9);
    expect(findBodyFrame(readBody("GARGANTUAN"), { pitch: 0.7, distance: 15 }, DESKTOP).distance).toBeGreaterThan(18);
  });

  it("закрита панеллю частина екрана відсуває камеру", () => {
    const body = readBody("LARGE");
    const look = { pitch: 0.7, distance: 3.2 };
    const [open, covered] = [DESKTOP, { ...DESKTOP, free: { width: 0.6, height: 0.5 } }].map((lens) => findBodyFrame(body, look, lens).distance);
    expect(covered).toBeCloseTo(open * 2, 5);
  });
});
