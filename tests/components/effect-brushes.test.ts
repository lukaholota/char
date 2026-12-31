import { describe, expect, it } from "vitest";
import { buildBolt, buildBoltTwigs, mixColors } from "@/components/games/cast-effects/effect-brushes";

describe("пензлі ефектів", () => {
  const from = { x: 0, y: 0 }, to = { x: 10, y: 0 };

  it("блискавка починається й закінчується там, де їй сказали, і щоразу та сама для того самого зерна", () => {
    const bolt = buildBolt(from, to, 5);
    expect(bolt[0]).toEqual(from);
    expect(bolt.at(-1)).toEqual(to);
    expect(bolt).toEqual(buildBolt(from, to, 5));
    expect(bolt).not.toEqual(buildBolt(from, to, 6));
    expect(Math.max(...bolt.map(({ y }) => Math.abs(y)))).toBeLessThan(5);
  });

  it("гілки ростуть із самої блискавки", () => {
    const bolt = buildBolt(from, to, 5);
    const twigs = buildBoltTwigs(bolt, 6, 2, 5);
    expect(twigs).toHaveLength(6);
    for (const [start] of twigs) expect(bolt).toContainEqual(start);
  });

  it("змішує кольори", () => expect(mixColors("#000000", "#ff8000", 0.5)).toBe("#804000"));
});
