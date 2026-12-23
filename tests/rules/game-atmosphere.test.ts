import { describe, expect, it } from "vitest";
import { buildOwnSoundKey, DEFAULT_ATMOSPHERE, findOwnSoundFile, findOwnSoundKeys, isAmbientSoundKey, isOwnSoundKey, isSceneSoundKey, isSoundEffectKey, joinCampaignTracks, parseAmbience, parseSceneAtmosphere, readAmbience, readOwnSoundName, readSceneAtmosphere, removeTrack, startTrack, toggleAmbienceLayer } from "@/rules/game-atmosphere";
import type { TrackState } from "@/rules/scene-tracks";

const FILE_ID = "0b6f3c1e-8a2d-4c4e-9f00-1234567890ab";

describe("атмосфера сцени", () => {
  it("приймає лише відомі погоду й відтінок", () => {
    const snowy = { ...DEFAULT_ATMOSPHERE, weather: "snow", tint: "ethereal" };
    expect(parseSceneAtmosphere(snowy)).toEqual(snowy);
    expect(parseSceneAtmosphere({ ...DEFAULT_ATMOSPHERE, weather: "hail" })).toBeNull();
    expect(parseSceneAtmosphere({ weather: "none", tint: "none" })).toBeNull();
    expect(parseSceneAtmosphere(null)).toBeNull();
  });

  it("швидкість і сила — цілі відсотки в межах, колір — hex", () => {
    const tinted = { ...DEFAULT_ATMOSPHERE, weather: "rain", weatherSpeed: 300, weatherColor: "#3B82F6", tint: "custom", tintColor: "#ff0000", tintStrength: 20 };
    expect(parseSceneAtmosphere(tinted)).toEqual({ ...tinted, weatherColor: "#3b82f6" });
    expect(parseSceneAtmosphere({ ...tinted, weatherSpeed: 325 })).toBeNull();
    expect(parseSceneAtmosphere({ ...tinted, weatherSpeed: 12.5 })).toBeNull();
    expect(parseSceneAtmosphere({ ...tinted, tintStrength: 10 })).toBeNull();
    expect(parseSceneAtmosphere({ ...tinted, weatherColor: "blue" })).toBeNull();
    expect(parseSceneAtmosphere({ ...tinted, tintColor: null })).toBeNull();
  });

  it("зіпсований рядок сцени читається як ясна погода без відтінку", () => {
    expect(readSceneAtmosphere(undefined)).toEqual(DEFAULT_ATMOSPHERE);
    expect(readSceneAtmosphere({ ...DEFAULT_ATMOSPHERE, tint: "acid" })).toEqual(DEFAULT_ATMOSPHERE);
    expect(readSceneAtmosphere({ ...DEFAULT_ATMOSPHERE, weather: "blizzard" }).weather).toBe("blizzard");
  });

  it("ефект і фон беруться лише з вбудованих переліків", () => {
    expect(isSoundEffectKey("thunder")).toBe(true);
    expect(isSoundEffectKey("rain")).toBe(false);
    expect(isSoundEffectKey("own:12")).toBe(false);
    expect(isAmbientSoundKey("rain")).toBe(true);
    expect(isAmbientSoundKey("thunder")).toBe(false);
  });

  it("свій звук — це uuid файлу, а не довільний рядок", () => {
    const key = buildOwnSoundKey(FILE_ID);
    expect(isOwnSoundKey(key)).toBe(true);
    expect(isSceneSoundKey(key)).toBe(true);
    expect(isSceneSoundKey("thunder")).toBe(true);
    expect(isOwnSoundKey("own:12")).toBe(false);
    expect(isOwnSoundKey(`own:${FILE_ID}/../x`)).toBe(false);
    expect(isSceneSoundKey("rain")).toBe(false);
    expect(findOwnSoundFile(key)).toBe(`scene-sounds/${FILE_ID}`);
    expect(findOwnSoundKeys([{ key: "rain", volume: 50 }, { key, volume: 50 }])).toEqual([key]);
  });

  it("назва свого звуку береться з імені файлу", () => {
    expect(readOwnSoundName("tavern_music-loop.mp3")).toBe("tavern music loop");
    expect(readOwnSoundName(".mp3")).toBe("Свій звук");
    expect(readOwnSoundName(`${"д".repeat(60)}.wav`)).toHaveLength(40);
  });

  it("фон читається без дублів і зіпсованих шарів, гучність тримається в межах", () => {
    expect(readAmbience([{ key: "rain", volume: 300 }, { key: "rain", volume: 10 }, { key: "sea", volume: 1 }, { key: "own:3", volume: 50 }, { key: "thunder", volume: 50 }, "x"])).toEqual([{ key: "rain", volume: 100 }, { key: "sea", volume: 5 }]);
    expect(parseAmbience([{ key: `own:${FILE_ID}`, volume: 30 }])).toEqual([{ key: `own:${FILE_ID}`, volume: 30, track: { onEnd: "loop", startedAt: 0, pausedAt: null, duration: null } }]);
    expect(parseAmbience([{ key: `own:${FILE_ID}`, volume: 30, track: { onEnd: "shuffle", startedAt: null, pausedAt: null, duration: 60 } }])).toBeNull();
    expect(readAmbience("rain")).toEqual([]);
    expect(parseAmbience([{ key: "sea", volume: 40.4 }])).toEqual([{ key: "sea", volume: 40 }]);
    expect(parseAmbience([{ key: "sea", volume: 40 }, { key: "boom", volume: 40 }])).toBeNull();
    expect(parseAmbience(Array.from({ length: 13 }, (_, index) => ({ key: `own:${FILE_ID.slice(0, -2)}${String(index).padStart(2, "0")}`, volume: 40 })))).toBeNull();
  });

  it("перемикач додає шар із типовою гучністю, прибирає наявний і не перевищує межу", () => {
    const one = toggleAmbienceLayer([], "fire");
    expect(one).toEqual([{ key: "fire", volume: 60 }]);
    expect(toggleAmbienceLayer(one, "fire")).toEqual([]);
    const full = Array.from({ length: 12 }, (_, index) => ({ key: `own:${FILE_ID.slice(0, -2)}${String(index).padStart(2, "0")}` as const, volume: 50 }));
    expect(toggleAmbienceLayer(full, "rain")).toBe(full);
  });

  const buildTrackKey = (index: number) => `own:${FILE_ID.slice(0, -2)}${String(index).padStart(2, "0")}` as const;
  const buildTrack = (index: number, track: Partial<TrackState> = {}) => ({ key: buildTrackKey(index), volume: 50, track: { onEnd: "stop" as const, startedAt: null, pausedAt: null, duration: 10, ...track } });

  it.each([
    [24.9, "stop", 100],
    [25, "loop", 60],
    [null, "loop", 60],
  ])("свій звук на %s с стартує в режимі «%s»", (duration, onEnd, volume) => {
    expect(startTrack([], buildTrackKey(1), duration, 25_000)).toEqual([{ key: buildTrackKey(1), volume, track: { onEnd, startedAt: 25_000, pausedAt: null, duration } }]);
  });

  it("повторний запуск грає той самий трек з нуля й лишає його режим", () => {
    const [again] = startTrack([buildTrack(1, { startedAt: 0 })], buildTrackKey(1), 10, 60_000);
    expect(again.track).toEqual({ onEnd: "stop", startedAt: 60_000, pausedAt: null, duration: 10 });
  });

  it("новий звук прибирає лише дограні короткі, а плейлист із «Далі» лишає цілим", () => {
    const layers = [buildTrack(1, { startedAt: 0 }), buildTrack(2, { startedAt: 55_000 }), buildTrack(3, { pausedAt: 4 }), buildTrack(4, { duration: 90 }), buildTrack(5, { onEnd: "loop" })];
    const keysAfter = (tracks: typeof layers) => startTrack(tracks, buildTrackKey(9), 10, 60_000).map((layer) => layer.key);
    expect(keysAfter(layers)).toEqual([2, 3, 4, 5, 9].map(buildTrackKey));
    expect(keysAfter([...layers, buildTrack(6, { onEnd: "next" })])).toEqual([1, 2, 3, 4, 5, 6, 9].map(buildTrackKey));
  });

  it("понад межу треків не додає, а прибирає лише вибраний", () => {
    const full = Array.from({ length: 12 }, (_, index) => buildTrack(index, { onEnd: "loop" }));
    expect(startTrack(full, buildTrackKey(99), 10, 0)).toBe(full);
    expect(removeTrack(full, buildTrackKey(0), 0)).toHaveLength(11);
  });
});

it("треки спільні для кампанії, а фон лишається на своїй сцені", () => {
  const track: TrackState = { onEnd: "loop", startedAt: 1_000, pausedAt: null, duration: 90 };
  const music = { key: buildOwnSoundKey(FILE_ID), volume: 60, track };
  expect(joinCampaignTracks([{ key: "rain", volume: 25 }, { ...music, volume: 10 }], [music])).toEqual([{ key: "rain", volume: 25 }, music]);
  expect(joinCampaignTracks(null, [music])).toEqual([music]);
  expect(joinCampaignTracks([{ key: "rain", volume: 25 }], null)).toEqual([{ key: "rain", volume: 25 }]);
});
