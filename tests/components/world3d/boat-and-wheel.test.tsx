import { type BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createDice, MeshWriter } from "@/components/games/world3d/mesh-writer";
import { drawWheel } from "@/components/games/world3d/prop-parts";
import { openWholePack } from "./open-packs";

/// Зазор між землею й дном під лінією опори: від корми до місця, де піднімається ніс.
function listGapsUnderKeel(hull: BufferGeometry): number[] {
  const mesh = new Mesh(hull, new MeshBasicMaterial({ side: DoubleSide }));
  return Array.from({ length: 28 }, (_, step) => {
    const [touch] = new Raycaster(new Vector3(0.003, -1, 1.7 - step / 10), new Vector3(0, 1, 0)).intersectObject(mesh);
    return touch ? touch.point.y : Infinity;
  });
}

describe("човен і колесо", () => {
  it("човен спирається кілем від корми до підйому носа: зазор під ним не більший за два сантиметри", () => {
    for (const level of openWholePack("public/world3d/decor", "cargo").get("rowboat")!.levels) {
      for (const gap of listGapsUnderKeel(level!)) expect(Math.abs(gap)).toBeLessThanOrEqual(0.02);
    }
  });

  it.each([false, true])("обід круглий і на Економному: %s", (isLight) => {
    const writer = new MeshWriter(isLight);
    drawWheel(writer, createDice(7), 0.5, 8, 0.08);
    const { position } = writer.build().attributes;
    const angles = new Set<number>();
    for (let at = 0; at < position.count; at++) {
      const spot = new Vector3().fromBufferAttribute(position, at);
      if (Math.hypot(spot.y, spot.z) > 0.49) angles.add(Math.round((Math.atan2(spot.y, spot.z) * 180) / Math.PI + 360) % 360);
    }
    expect(angles.size).toBeGreaterThanOrEqual(18);
  });
});
