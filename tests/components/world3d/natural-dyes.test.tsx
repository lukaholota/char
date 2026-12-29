// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { LOOK_PANELS } from "@/components/games/world3d/workshop/LookPanels";
import { DEFAULT_APPEARANCE, HERO_DYES, NATURAL_DYES } from "@/rules/world3d/appearance";

afterEach(cleanup);
const WearPanel = LOOK_PANELS.wear;
const undyed = { ...DEFAULT_APPEARANCE, dyes: {} };

it("зразок непофарбованої тканини має колір матеріалу, а не порожній", () => {
  render(<WearPanel look={undyed} change={vi.fn()} settle={vi.fn()} play={vi.fn()} />);
  fireEvent.click(screen.getByRole("radio", { name: "Кольори" }));
  const samples = within(screen.getByRole("radiogroup", { name: "Що фарбуємо" })).getAllByRole("radio").map((radio) => radio.querySelector("span")!.style.backgroundColor);
  expect(samples).toHaveLength(7);
  expect(samples).not.toContain("");
});

it("герой без фарб убраний у ті самі кольори, що й зразки; фарба їх перекриває", () => {
  const worn = Object.values(buildLookFromRecipe(undyed).dyes);
  for (const dye of HERO_DYES) expect(worn).toContain(NATURAL_DYES[dye]);
  const dyed = Object.values(buildLookFromRecipe({ ...undyed, dyes: { shirt: "#112233" } }).dyes);
  expect(dyed).toContain("#112233");
  expect(dyed).not.toContain(NATURAL_DYES.shirt);
});
