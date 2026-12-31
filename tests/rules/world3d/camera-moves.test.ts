import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CAMERA_DISTANCE, findPanSpeed, findZoomedTarget, findZoomedTilt, findZoomPitch, isDrag, NO_RUN, ORBIT_PITCH, readWheel, type WheelRun } from "@/rules/world3d/camera-moves";

const DEGREE = Math.PI / 180;
type Notch = Parameters<typeof readWheel>[0];
const spin = (deltaY: number, notch: Partial<Notch> = {}): Notch => ({ deltaX: 0, deltaY, deltaMode: 0, ctrlKey: false, shiftKey: false, timeStamp: 1000, ...notch });

describe("нахил від відстані", () => {
  it("впритул камера нижча й дивиться полого, здалеку — висока й крута", () => {
    expect(findZoomPitch(CAMERA_DISTANCE.min) / DEGREE).toBeCloseTo(19.05, 1);
    expect(findZoomPitch(12) / DEGREE).toBeCloseTo(40, 0);
    expect(findZoomPitch(24)).toBeCloseTo(0.82, 3);
    expect(findZoomPitch(CAMERA_DISTANCE.max) / DEGREE).toBeCloseTo(55.7, 0);
  });

  it("обраний рукою нахил переживає будь-яку кількість кроків туди й назад, навіть крізь межу", () => {
    for (const pitch of [0.3, 0.6, 0.82, 1.2, 1.484]) {
      let now = { pitch, tilt: 0 };
      const stops = [24, 12, 3.2, 10, 40, 78, 24];
      for (let index = 1; index < stops.length; index += 1) {
        now = findZoomedTilt(now, stops[index - 1], stops[index]);
        expect(now.pitch).toBeGreaterThanOrEqual(ORBIT_PITCH.min);
        expect(now.pitch).toBeLessThanOrEqual(ORBIT_PITCH.max);
      }
      expect(now.pitch).toBeCloseTo(pitch, 9);
    }
  });

  it("погляд, піднятий над обрієм, коліща не опускає", () => {
    expect(findZoomedTilt({ pitch: -0.4, tilt: 0.1 }, 24, 12)).toEqual({ pitch: -0.4, tilt: 0.1 });
  });
});

describe("точка під курсором", () => {
  const show = (look: { target: Vector3; yaw: number; pitch: number; distance: number }, point: Vector3) => {
    const camera = new PerspectiveCamera(42, 1.5, 0.1, 500);
    const flat = Math.cos(look.pitch) * look.distance;
    camera.position.set(look.target.x + Math.sin(look.yaw) * flat, look.target.y + Math.sin(look.pitch) * look.distance, look.target.z + Math.cos(look.yaw) * flat);
    camera.lookAt(look.target);
    camera.updateMatrixWorld();
    return point.clone().project(camera);
  };

  it.each([[24, 18], [24, 40], [6, 3.2], [40, 12]])("%d → %d м: лишається на місці попри зміну нахилу", (from, to) => {
    const look = { target: new Vector3(3, 0.9, -5), yaw: 0.7, pitch: findZoomPitch(from), distance: from };
    for (const point of [new Vector3(6, 0, -8), new Vector3(1, 0, -3), new Vector3(4, 2, -5)]) {
      const pitch = findZoomPitch(to);
      const { x, z } = findZoomedTarget(look, { pitch, distance: to }, point);
      const [before, after] = [show(look, point), show({ ...look, target: new Vector3(x, 0.9, z), pitch, distance: to }, point)];
      expect(after.x).toBeCloseTo(before.x, 6);
      expect(after.y).toBeCloseTo(before.y, 6);
    }
  });

  it("точка коло обрію не відкидає погляд за край світу", () => {
    const look = { target: { x: 0, y: 0.9, z: 0 }, yaw: 0, pitch: 0.3, distance: 10 };
    const { x, z } = findZoomedTarget(look, { pitch: 0.27, distance: 9 }, { x: 0, y: 0, z: -200 });
    expect(x).toBeCloseTo(0);
    expect(Math.abs(z)).toBeLessThan(25);
    const behind = findZoomedTarget(look, { pitch: 0.3, distance: 5 }, { x: 0, y: 0, z: 30 });
    expect(behind.z).toBeCloseTo(15);
  });
});

describe("коліща", () => {
  const roll = (count: number, gapMs: number, pixels = 100) => {
    let run: WheelRun = NO_RUN;
    return Array.from({ length: count }, (_, index) => {
      const read = readWheel(spin(pixels, { timeStamp: 1000 + index * gapMs }), run);
      run = read.run;
      return read.factor;
    });
  };

  it("один клік — близько 5 %, і повільні кліки не розганяються", () => {
    for (const factor of roll(4, 1500)) expect(factor).toBeCloseTo(1.051, 2);
  });

  it("кліки поспіль розганяються втричі, не більше", () => {
    const factors = roll(20, 40);
    expect(factors[0]).toBeCloseTo(1.051, 2);
    for (let index = 1; index < factors.length; index += 1) expect(factors[index]).toBeGreaterThanOrEqual(factors[index - 1]);
    expect(factors.at(-1)).toBeCloseTo(Math.exp(0.15), 5);
  });

  it("поворот у другий бік починає розгін спочатку", () => {
    let { run } = readWheel(spin(100), { pixels: 900, at: 990 });
    expect(run.pixels).toBeGreaterThan(900);
    const back = readWheel(spin(-100), run);
    run = back.run;
    expect(back.factor).toBeCloseTo(Math.exp(-0.05), 5);
    expect(run.pixels).toBe(-100);
  });

  it("клік миші на macOS, рядки Firefox і сторінки дають подібний крок", () => {
    const steps = [spin(4.000244140625), spin(3, { deltaMode: 1 }), spin(1, { deltaMode: 2 }), spin(0, { shiftKey: true, deltaX: 100 })].map((wheel) => readWheel(wheel, NO_RUN).factor);
    for (const factor of steps) {
      expect(factor).toBeGreaterThan(1.025);
      expect(factor).toBeLessThan(1.08);
    }
  });

  it("тачпад зводить пальці плавно, а мимовільний рух убік відстані не міняє", () => {
    expect(readWheel(spin(3, { ctrlKey: true }), { pixels: 500, at: 1000 })).toEqual({ factor: Math.exp(0.027), run: NO_RUN });
    expect(readWheel(spin(100, { ctrlKey: true }), NO_RUN).factor).toBeCloseTo(1.051, 2);
    expect(readWheel(spin(0, { deltaX: 40 }), NO_RUN).factor).toBe(1);
  });
});

describe("клацання чи перетягування", () => {
  it("швидке клацання терпить тремтіння руки, повільне — менше, палець — більше за мишу", () => {
    expect([3, 6, 10, 12, 13].map((moved) => isDrag(moved, 150, "mouse"))).toEqual([false, false, false, false, true]);
    expect([5, 7].map((moved) => isDrag(moved, 400, "mouse"))).toEqual([false, true]);
    expect([isDrag(17, 100, "touch"), isDrag(13, 400, "touch"), isDrag(13, 100, "pen"), isDrag(10, 400, "pen")]).toEqual([false, true, false, true]);
  });
});

it("швидкість погляду росте з відстанню й ніде не повзе", () => {
  expect([3.2, 15, 24, 78].map((distance) => Math.round(findPanSpeed(distance)))).toEqual([8, 22, 33, 98]);
});
