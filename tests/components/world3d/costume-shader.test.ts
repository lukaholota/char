import { expect, it } from "vitest";
import { createCostumeMaterial } from "@/components/games/world3d/hero/costume-material";

it("у шейдері лахміття від'ємна координата не склеюється з мінусом в оператор", () => {
  const shader = { vertexShader: "", fragmentShader: "#include <map_fragment>", uniforms: {} };
  createCostumeMaterial({} as never, { value: null } as never, {}, "grave").onBeforeCompile(shader as never, null as never);
  expect(shader.fragmentShader).toContain("uWorn>2.5");
  expect(shader.fragmentShader).not.toMatch(/--\d/);
});
