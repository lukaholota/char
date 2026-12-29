import { expect, it } from "vitest";
import { ACTS } from "@/components/games/world3d/motion/hero-acts";
import { EMOTES, findEmote } from "@/rules/world3d/emotes";

it("кожна емоція має власний номер, назву й рух, який герой уміє", () => {
  expect(new Set(EMOTES.map(({ id }) => id)).size).toBe(EMOTES.length);
  expect(new Set(EMOTES.map(({ name }) => name)).size).toBe(EMOTES.length);
  for (const { act } of EMOTES) expect(ACTS).toHaveProperty(act);
});

it("чужого чи зіпсованого номера емоції немає", () => {
  expect(findEmote("dance")?.name).toBe("Танець");
  for (const id of ["fall", "", null, undefined, 3, "toString"]) expect(findEmote(id)).toBeNull();
});
