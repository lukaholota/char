import { describe, expect, it } from "vitest";
import { COSTUME_KINDS } from "@/components/games/world3d/hero/costume-material";
import { liftOverlays, spreadSkirt } from "@/components/games/world3d/hero/spread-skirt";

const buildRing = (radius: number, height = 0.5) => Float32Array.from(Array.from({ length: 128 }, (_, at) => (at / 128) * 2 * Math.PI).flatMap((turn) => [radius * Math.sin(turn), height, 0.02 + radius * Math.cos(turn)]));
const listRadii = (spots: Float32Array) => Array.from({ length: spots.length / 3 }, (_, at) => Math.hypot(spots[at * 3], spots[at * 3 + 2] - 0.02));

describe("поли повного героя", () => {
  it("обходять штани й халяви, що вийшли крізь них", () => {
    const skirt = buildRing(0.2);
    spreadSkirt(skirt, [buildRing(0.23)]);
    expect(Math.min(...listRadii(skirt))).toBeGreaterThan(0.23);
  });

  it("лишаються на місці, коли під ними вільно", () => {
    const skirt = buildRing(0.3);
    spreadSkirt(skirt, [buildRing(0.23)]);
    expect(skirt).toEqual(buildRing(0.3));
  });
});

describe("пояс при великих сідницях", () => {
  const liftSpot = (kind: (typeof COSTUME_KINDS)[number], height: number) => {
    const spot = Float32Array.of(0.2, height, 0.02);
    liftOverlays(spot, spot.slice(), [COSTUME_KINDS.indexOf(kind)], 1);
    return spot[0];
  };

  it("відходить разом із полами під ним, тож корсет не лізе крізь спідницю", () => {
    expect(liftSpot("leather", 1.05)).toBeGreaterThan(0.21);
    expect(liftSpot("velvet", 1.05)).toBe(liftSpot("leather", 1.05));
  });

  it("не тягне лати крізь себе й не чіпає тканину поза смугою", () => {
    expect(liftSpot("steel", 1.05)).toBeCloseTo(0.2);
    expect(liftSpot("velvet", 0.9)).toBeCloseTo(0.2);
  });
});
