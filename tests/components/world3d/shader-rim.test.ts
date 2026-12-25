import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WORLD = join(process.cwd(), "src/components/games/world3d");
/// dot двох одиничних векторів через округлення буває трохи більший за 1: основа відʼємна, pow дає NaN, а bloom роздуває його в білу цятку.
const UNSAFE_RIM = /pow\(\s*1\.-(?:abs\()?dot\(/;

describe("світло по краю у шейдерах", () => {
  it("не підносить до степеня відʼємну основу", () => {
    const unsafe = readdirSync(WORLD, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts"))
      .filter((file) => UNSAFE_RIM.test(readFileSync(join(WORLD, file), "utf8")));
    expect(unsafe).toEqual([]);
  });

  it("впізнає небезпечний запис", () => {
    expect(UNSAFE_RIM.test("pow(1.-abs(dot(n,eye)),2.)")).toBe(true);
    expect(UNSAFE_RIM.test("pow(max(1.-abs(dot(n,eye)),0.),2.)")).toBe(false);
  });
});
