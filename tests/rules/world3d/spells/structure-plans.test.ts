import { describe, expect, it } from "vitest";
import { planStructure, type StructureForm } from "@/rules/world3d/spells/structure-plans";

const FORMS: [StructureForm, number, number][] = [["wall", 5.5, 2], ["tower", 1.2, 3], ["fort", 4.2, 2], ["dome", 4, 2], ["door", 1.2, 2.1], ["cage", 2.4, 2.4], ["temple", 4.5, 2.8]];
const roll = () => 0.5;

describe("план споруди", () => {
  it.each(FORMS)("%s: брили тримаються розміру, рушають у свій час і починають шлях під землею", (form, meters, tall) => {
    const blocks = planStructure(form, meters, tall, roll);
    expect(blocks.length).toBeGreaterThan(3);
    expect(blocks.length).toBeLessThan(90);
    for (const { at: [x, y, z], size, lean, delay, rise } of blocks) {
      expect(Math.hypot(x, z)).toBeLessThan(meters);
      expect(y + size[1] * Math.cos(lean)).toBeLessThan(tall * 1.3);
      expect(Math.min(...size)).toBeGreaterThan(0);
      expect(delay).toBeGreaterThanOrEqual(0);
      expect(delay).toBeLessThan(1);
      expect(y - rise).toBeLessThanOrEqual(0);
    }
    expect(Math.max(...blocks.map(({ at, size, lean }) => at[1] + size[1] * Math.cos(lean)))).toBeGreaterThan(tall * 0.8);
  });

  it("плити стіни рушають одна за одною через половину шляху", () => {
    const delays = planStructure("wall", 5.5, 2, roll).map(({ delay }) => delay);
    delays.slice(1).forEach((delay, index) => expect(delay - delays[index]).toBeCloseTo(delays[1]));
  });

  it("поперечини клітки замикаються після останнього прута, а дах храму — після колон", () => {
    const cage = planStructure("cage", 2.4, 2.4, roll);
    const [bars, rails] = [cage.filter(({ size }) => size[1] === 2.4), cage.filter(({ size }) => size[1] < 0.2)];
    expect(Math.max(...bars.map(({ delay }) => delay))).toBeLessThan(Math.min(...rails.map(({ delay }) => delay)));
    const temple = planStructure("temple", 4.5, 2.8, roll);
    const columns = temple.filter(({ size }) => size[1] > 1.2 && size[0] < 0.5);
    expect(Math.max(...columns.map(({ delay }) => delay))).toBeLessThan(Math.min(...temple.filter(({ lean }) => lean > 0).map(({ delay }) => delay)));
  });

  it("у фортеці стіни рушають після всіх чотирьох башт", () => {
    const delays = planStructure("fort", 4.2, 2, roll).filter(({ isBrick }) => isBrick).map(({ delay }) => delay);
    expect(delays).toHaveLength(8);
    expect(Math.max(...delays.slice(0, 4))).toBeLessThan(Math.min(...delays.slice(4)));
  });
});
