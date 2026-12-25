// @vitest-environment jsdom
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { expect, it } from "vitest";
import { closeSolidMeshes } from "@/components/games/world3d/assets/open-file-scene";

it("суцільне з позначкою «прозоре» малюється непрозорим, а скло й фарба з прозорістю — ні", () => {
  const painted = new BufferGeometry().setAttribute("color", new BufferAttribute(new Float32Array(4), 4));
  const [cloth, glass, veil] = [1, 0.3, 1].map((opacity) => new MeshStandardMaterial({ transparent: true, opacity, depthWrite: false }));
  closeSolidMeshes(new Group().add(new Mesh(new BufferGeometry(), cloth), new Mesh(new BufferGeometry(), glass), new Mesh(painted, veil)));
  expect(cloth).toMatchObject({ transparent: false, depthWrite: true });
  expect(glass).toMatchObject({ transparent: true, depthWrite: false });
  expect(veil).toMatchObject({ transparent: true, depthWrite: true });
});
