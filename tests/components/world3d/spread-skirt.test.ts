import { describe, expect, it } from "vitest";
import { COSTUME_KINDS } from "@/components/games/world3d/hero/costume-material";
import { findStuds, hangBook, liftOverlays, spreadSkirt } from "@/components/games/world3d/hero/spread-skirt";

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
  const liftSpot = (kind: (typeof COSTUME_KINDS)[number], height: number, width = 0) => {
    const spot = Float32Array.of(0.2, height, 0.02, 0.2 + width, height, 0.02, 0.2, height, 0.02);
    const kinds = Array<number>(3).fill(COSTUME_KINDS.indexOf(kind));
    liftOverlays(spot, spot.slice(), kinds, findStuds(spot, kinds, [0, 1, 2]), 1);
    return spot[0];
  };

  it("відходить разом із полами під ним, тож корсет не лізе крізь спідницю", () => {
    expect(liftSpot("leather", 1.05)).toBeGreaterThan(0.21);
    expect(liftSpot("velvet", 1.05)).toBe(liftSpot("leather", 1.05));
  });

  it("бере з собою дрібну заклепку, щоб вона не тонула в поясі", () => {
    expect(liftSpot("steel", 1.05, 0.008)).toBe(liftSpot("leather", 1.05, 0.008));
  });

  it("не тягне лати крізь себе й не чіпає тканину поза смугою", () => {
    expect(liftSpot("steel", 1.05, 0.1)).toBeCloseTo(0.2);
    expect(liftSpot("velvet", 0.9)).toBeCloseTo(0.2);
  });
});

describe("книга на ланцюгах при повному тілі", () => {
  const hang = (pages: number[]) => {
    const spots = Float32Array.from([...pages, 0.25, 0.87, 0.02]);
    const kinds = (["linen", "linen", "linen", "velvet"] as const).map((kind) => COSTUME_KINDS.indexOf(kind));
    hangBook(spots, spots.slice(), kinds);
    return Array.from(spots);
  };

  it("лягає поверх мантії, а не крізь неї", () => {
    expect(hang([0.2, 0.85, 0, 0.2, 0.9, 0.02, 0.2, 0.9, 0.04])[0]).toBeGreaterThan(0.25);
  });

  it("не чіпає сорочку: широке полотно — не книга", () => {
    expect(hang([-0.2, 0.85, 0, 0.2, 0.9, 0.02, 0.2, 0.9, 0.04])[3]).toBeCloseTo(0.2);
  });
});
