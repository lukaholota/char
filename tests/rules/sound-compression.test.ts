import { describe, expect, it } from "vitest";
import { OWN_SOUND_LIMITS } from "@/rules/game-atmosphere";
import { isMp3, planSoundCompression } from "@/rules/sound-compression";

describe("planSoundCompression", () => {
  it("знижує якість лише тоді, коли довжина цього вимагає", () => {
    expect(planSoundCompression(40).bitrate).toBe(128);
    expect(planSoundCompression(5 * 60).bitrate).toBe(128);
    expect(planSoundCompression(7 * 60).bitrate).toBe(96);
    expect(planSoundCompression(9 * 60)).toMatchObject({ bitrate: 64, channels: 1, seconds: 540 });
  });

  it("обрізає довше за 10 хвилин", () => {
    expect(planSoundCompression(3600).seconds).toBe(600);
  });

  it("завжди вміщається в ліміт завантаження", () => {
    for (let duration = 1; duration < 1200; duration++) {
      const { seconds, bitrate } = planSoundCompression(duration);
      expect((seconds * bitrate * 1000) / 8).toBeLessThan(OWN_SOUND_LIMITS.bytes);
    }
  });
});

it("впізнає MP3 і без типу від браузера", () => {
  expect(isMp3({ type: "", name: "Бій.MP3" })).toBe(true);
  expect(isMp3({ type: "audio/mpeg", name: "бій" })).toBe(true);
  expect(isMp3({ type: "audio/mp4", name: "бій.m4a" })).toBe(false);
});
