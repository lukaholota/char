// @vitest-environment jsdom
import { expect, it } from "vitest";
import { createFieldUniforms } from "@/components/games/world3d/spell-field";

it("до першого прицілювання матеріал не має ні зони, ні спалаху", () => {
  const { uFieldAt, uFieldWay, uFieldSide, uFlashAt } = createFieldUniforms();
  for (const uniform of [uFieldAt, uFieldWay, uFieldSide, uFlashAt]) expect(uniform.value.toArray()).toEqual([0, 0, 0, 0]);
});
