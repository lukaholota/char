import { describe, expect, it } from "vitest";
import { takeUploadSlot } from "./upload-slots";

function take(userId: number, now?: number) {
  const slot = takeUploadSlot(userId, now);
  if ("refusal" in slot) throw new Error(slot.refusal);
  return slot;
}

const MEGABYTE = 1024 * 1024;

describe("черга завантажень", () => {
  it("одна людина вантажить по одному файлу, а чужі повільні тіла нікого не тримають", () => {
    const slow = [1, 2, 3, 4, 5, 6].map((userId) => take(userId));
    expect(() => take(1)).toThrow("busy");
    const next = take(7);
    expect(next.holdBytes(40 * MEGABYTE)).toBe(true);
    for (const slot of [...slow, next]) slot.release();
  });

  it("памʼять для тіл спільна й повертається після обробки", () => {
    const [first, second] = [take(1), take(2)];
    expect(first.holdBytes(100 * MEGABYTE)).toBe(true);
    expect(second.holdBytes(29 * MEGABYTE)).toBe(false);
    expect(second.holdBytes(28 * MEGABYTE)).toBe(true);
    first.release();
    expect(second.holdBytes(100 * MEGABYTE)).toBe(true);
    second.release();
  });

  it("двадцять спроб за десять хвилин, далі — пауза", () => {
    const start = 1_000_000;
    for (let at = 0; at < 20; at += 1) take(9, start + at).release();
    expect(() => take(9, start + 30)).toThrow("too_fast");
    take(9, start + 11 * 60_000).release();
  });
});
