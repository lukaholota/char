import { describe, expect, it } from "vitest";
import { Cage, CageLinks } from "@/components/games/world3d/hero/cage";

describe("Cage", () => {
  it("на повному тілі не відносить далеку тканину пропорційно відстані", () => {
    const rests = [0, 0, 0];
    const spots = new Cage(new CageLinks(rests, 1, 0.02, 0.014, 0.012), rests, [2, 1, 2]).push(Float32Array.of(0.2, 0, 0));
    expect(spots[0]).toBeCloseTo(0.25, 3);
  });

  it("позаду тіла відсуває тканину від повноти щонайбільше на прилеглий відступ", () => {
    const rests = [0, 0, 0];
    const spots = new Cage(new CageLinks(rests, 1, 0.02, 0.014, 0.012), rests, [2, 1, 2]).push(Float32Array.of(0, 0, -0.04));
    expect(spots[2]).toBeCloseTo(-0.052, 3);
  });
});
