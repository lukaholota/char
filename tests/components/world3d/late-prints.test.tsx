import { afterEach, expect, it, vi } from "vitest";
import type { Camera, Scene, WebGLRenderer } from "three";
import { ContactShadows, findPropStain } from "@/components/games/world3d/contact-shadows";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";

const { net } = vi.hoisted(() => ({ net: { isLost: true } }));
vi.mock("@/components/games/world3d/insist", () => ({ insist: async (work: () => Promise<void>) => { if (net.isLost) throw new TypeError("Failed to fetch"); await work(); } }));

const floor = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [12000, 300, 12000], material: "stone", holes: [] } as unknown as WorldNode;
const barrel = { id: "barrel", kind: "prop", model: "barrel", at: [0, 0, 0], yaw: 0, scale: 1 } as unknown as WorldNode;
const ownModel = { id: "own", kind: "asset", at: [3000, 0, 0], yaw: 0, scale: 1, size: [900, 900, 900] } as unknown as WorldNode;

function openShadows() {
  const shadows = new ContactShadows({ value: null });
  shadows.showProps([floor, barrel, ownModel], buildWorldSpace([floor]), () => 0);
  const { uPrinted } = shadows.mesh.material.uniforms;
  const readPrinted = () => { shadows.mesh.onBeforeRender(...([null, null, null] as unknown as [WebGLRenderer, Scene, Camera, never, never, never])); return uPrinted.value as number; };
  return { shadows, readPrinted, countStains: () => shadows.mesh.geometry.instanceCount };
}

afterEach(() => vi.restoreAllMocks());

it("сліди речей не приїхали: плями лишаються, як були, а збій видно в консолі", async () => {
  const complain = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { shadows, readPrinted, countStains } = openShadows();
  expect(countStains()).toBe(1);
  await shadows.bringPrints();
  expect([countStains(), readPrinted()]).toEqual([1, 1]);
  expect(complain).toHaveBeenCalledOnce();
  shadows.dispose();
});

it("сліди, що приїхали, проступають плавно; після виходу й удруге їх не чіпаємо", async () => {
  net.isLost = false;
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  const [left, stayed] = [openShadows(), openShadows()];
  left.shadows.dispose();
  await Promise.all([left.shadows.bringPrints(), stayed.shadows.bringPrints()]);
  expect([left.countStains(), stayed.countStains()]).toEqual([1, 2]);
  const shades = [1000, 1200, 1400, 9000].map((now) => { clock.mockReturnValue(now); return stayed.readPrinted(); });
  expect(shades).toEqual([0, 0.5, 1, 1]);
  await stayed.shadows.bringPrints();
  expect(stayed.readPrinted()).toBe(1);
  const later = openShadows();
  expect([later.countStains(), later.readPrinted()]).toEqual([2, 1]);
});

it.each([[1, 0.396], [3, 1.188], [0.5, 0.198]])("пляма під власною моделлю росте з її масштабом %s", (scale, half) => {
  const stain = findPropStain({ ...ownModel, scale } as WorldNode, buildWorldSpace([floor]), () => 0);
  expect([stain?.halfX, stain?.halfZ]).toEqual([expect.closeTo(half), expect.closeTo(half)]);
});
