import { Vector3, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { RockCut } from "@/components/games/world3d/rock-cut";
import type { Ground } from "@/components/games/world3d/build-terrain";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";

/// Ізсередини видно підлогу печери на 0 м; прибраний верх гори над нею — на 8 м.
const seen = { findHeight: () => 0 } as unknown as Ground;
const from: Vec3Mm = [0, 12_000, 10_000];
const to: Vec3Mm = [0, -8_000, -10_000];

describe("дотик крізь прибраний верх печери", () => {
  it("поки гора ціла, промінь іде з ока", () => {
    expect(new RockCut().skip(from, to, seen)).toBe(from);
  });

  it("над прибраним верхом промінь починається вже в печері", () => {
    const rock = new RockCut();
    rock.findHiddenLid = () => 8;
    const [, y, z] = rock.skip(from, to, seen);
    expect(y).toBeLessThan(7_850);
    expect(y).toBeGreaterThan(7_000);
    expect(z).toBeLessThan(from[2]);
  });

  it("де печери під горою нема, нічого не пропускає", () => {
    const rock = new RockCut();
    rock.findHiddenLid = () => null;
    expect(rock.skip(from, to, seen)).toBe(from);
  });
});

describe("зріз верху гори", () => {
  it("не залежить від нахилу: інакше спільні кути схилу й стіни печери розходяться, і крізь щілину світить небо", () => {
    const material = { onBeforeCompile: () => {} } as unknown as MeshStandardMaterial;
    new RockCut().trim(material);
    const shader = { uniforms: {}, vertexShader: "#include <common>\n#include <project_vertex>", fragmentShader: "#include <common>\n#include <opaque_fragment>" };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain("findCutTop(at)");
    expect(shader.vertexShader).not.toContain("objectNormal");
  });
});

describe("зали одна над одною", () => {
  const hall = (id: string, x: number, y: number) => ({ id, kind: "zone", use: "interior", at: [x, y, 0], yaw: 0, size: [20_000, 4900, 20_000] }) as unknown as WorldNode;

  it("герой у нижній залі ріже породу за її підлогою, а не за верхньою, під краєм якої стоїть", () => {
    const rock = new RockCut();
    rock.show([hall("upper", 0, -2300), hall("lower", -12_000, -6300)], true);
    rock.update([-9000, -3100, 0], new Vector3(0, 10, 10), { findHeight: (x: number) => (x < -6 ? -4 : 0) } as unknown as Ground, false);
    expect(rock.uniforms.uRockAt.value.toArray()).toEqual([-12, -4, 0]);
  });
});
