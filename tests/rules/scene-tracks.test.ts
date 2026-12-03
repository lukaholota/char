import { describe, expect, it } from "vitest";
import { fillTrackDurations, findLateOffset, findTrackPlayback, formatTrackTime, moveTrack, parseTrackState, pauseTrack, playTrack, seekTrack, setTrackEnd, settleTracks, stopTrack, type TrackState } from "@/rules/scene-tracks";

const track = (patch: Partial<TrackState> = {}): TrackState => ({ onEnd: "loop", startedAt: null, pausedAt: null, duration: 60, ...patch });
const own = (key: string, patch: Partial<TrackState> = {}) => ({ key, track: track(patch) });
const builtIn = { key: "rain" };
const playbackOf = (layers: { key: string; track?: TrackState }[], now: number) => Object.fromEntries(findTrackPlayback(layers, now).tracks);

describe("parseTrackState", () => {
  it("читає старий шар без стану як повтор з будь-якого місця", () => {
    expect(parseTrackState(undefined)).toEqual({ onEnd: "loop", startedAt: 0, pausedAt: null, duration: null });
  });

  it("відкидає сміття", () => {
    expect(parseTrackState(null)).toBeNull();
    expect(parseTrackState({ onEnd: "shuffle" })).toBeNull();
    expect(parseTrackState({ onEnd: "loop", startedAt: -1 })).toBeNull();
    expect(parseTrackState({ onEnd: "loop", duration: 0 })).toBeNull();
    expect(parseTrackState({ onEnd: "loop", pausedAt: 4 * 60 * 60 })).toBeNull();
  });

  it("трек, що грає, не тримає секунду паузи", () => {
    expect(parseTrackState({ onEnd: "next", startedAt: 1000, pausedAt: 5, duration: 30 })).toEqual({ onEnd: "next", startedAt: 1000, pausedAt: null, duration: 30 });
    expect(parseTrackState({ onEnd: "stop", pausedAt: 5 })).toEqual({ onEnd: "stop", startedAt: null, pausedAt: 5, duration: null });
  });
});

describe("findTrackPlayback", () => {
  it("повтор крутиться по колу й ніколи не міняє стан сам", () => {
    const result = findTrackPlayback([own("a", { startedAt: 0 })], 150_000);
    expect(result.tracks.get("a")).toEqual({ isPlaying: true, offset: 30 });
    expect(result.changesAt).toBeNull();
  });

  it("трек невідомої довжини грає далі без кінця", () => {
    expect(playbackOf([own("a", { startedAt: 0, duration: null, onEnd: "stop" })], 500_000)).toEqual({ a: { isPlaying: true, offset: 500 } });
  });

  it("«стоп» грає до кінця й замовкає", () => {
    const layers = [own("a", { startedAt: 0, onEnd: "stop" })];
    expect(findTrackPlayback(layers, 10_000)).toEqual({ tracks: new Map([["a", { isPlaying: true, offset: 10 }]]), changesAt: 60_000 });
    expect(findTrackPlayback(layers, 61_000)).toEqual({ tracks: new Map([["a", { isPlaying: false, offset: 0 }]]), changesAt: null });
  });

  it("«далі» передає гру наступному своєму треку, минаючи вбудований фон", () => {
    const layers = [own("a", { startedAt: 0, onEnd: "next" }), builtIn, own("b", { duration: 30, onEnd: "stop" })];
    expect(playbackOf(layers, 70_000)).toEqual({ a: { isPlaying: false, offset: 0 }, b: { isPlaying: true, offset: 10 } });
    expect(findTrackPlayback(layers, 70_000).changesAt).toBe(90_000);
    expect(playbackOf(layers, 95_000).b.isPlaying).toBe(false);
  });

  it("плейлист, де всі «далі», крутиться по колу", () => {
    const layers = [own("a", { startedAt: 0, onEnd: "next" }), own("b", { duration: 30, onEnd: "next" })];
    expect(playbackOf(layers, 90_000 * 1000 + 65_000)).toEqual({ a: { isPlaying: false, offset: 0 }, b: { isPlaying: true, offset: 5 } });
  });

  it("пізніший запуск перебиває той, що дійшов ланцюжком", () => {
    const layers = [own("a", { startedAt: 0, onEnd: "next" }), own("b", { startedAt: 65_000, onEnd: "stop" })];
    expect(playbackOf(layers, 70_000).b).toEqual({ isPlaying: true, offset: 5 });
  });

  it("зупинений трек показує місце паузи", () => {
    expect(playbackOf([own("a", { pausedAt: 12 })], 0)).toEqual({ a: { isPlaying: false, offset: 12 } });
  });
});

describe("зміни треків", () => {
  const now = 100_000;

  it("пауза запамʼятовує місце, а гра продовжує з нього", () => {
    const paused = pauseTrack([own("a", { startedAt: 90_000 })], "a", now);
    expect(paused[0].track).toEqual(track({ pausedAt: 10 }));
    expect(playTrack(paused, "a", 200_000)[0].track).toEqual(track({ startedAt: 190_000 }));
    expect(playTrack([own("a", { startedAt: 90_000 })], "a", now)[0].track).toEqual(track({ startedAt: 90_000 }));
  });

  it("стоп повертає на початок", () => {
    expect(stopTrack([own("a", { startedAt: 90_000 })], "a", now)[0].track).toEqual(track());
  });

  it("перемотка не виходить за межі треку", () => {
    expect(seekTrack([own("a", { startedAt: 90_000 })], "a", 500, now)[0].track).toEqual(track({ startedAt: now - 60_000 }));
    expect(seekTrack([own("a", { pausedAt: 3 })], "a", -5, now)[0].track).toEqual(track({ pausedAt: 0 }));
  });

  it("зміна режиму фіксує плейлист, що вже перейшов далі", () => {
    const layers = [own("a", { startedAt: 0, onEnd: "next" }), own("b", { onEnd: "stop" })];
    const changed = setTrackEnd(layers, "a", "loop", now);
    expect(changed[0].track).toEqual(track({ onEnd: "loop" }));
    expect(changed[1].track).toEqual(track({ onEnd: "stop", startedAt: 60_000 }));
  });

  it("settleTracks не чіпає вбудовані фони", () => {
    expect(settleTracks([builtIn], now)).toEqual([builtIn]);
  });

  it("міняє місцями лише свої треки й не виходить за край", () => {
    const layers = [own("a"), builtIn, own("b")];
    expect(moveTrack(layers, "b", -1, now).map((layer) => layer.key)).toEqual(["b", "rain", "a"]);
    expect(moveTrack(layers, "a", -1, now)).toBe(layers);
    expect(moveTrack(layers, "rain", 1, now)).toBe(layers);
  });
});

describe("findLateOffset", () => {
  const short = track({ onEnd: "stop", startedAt: 0, duration: 10 });

  it("короткому звуку дає дограти ще 3 секунди", () => {
    expect(findLateOffset(short, 12_000)).toBe(12);
    expect(findLateOffset(short, 13_000)).toBeNull();
  });

  it("зупинений, зациклений і довгий замовкають одразу", () => {
    expect(findLateOffset({ ...short, startedAt: null }, 0)).toBeNull();
    expect(findLateOffset({ ...short, onEnd: "loop" }, 0)).toBeNull();
    expect(findLateOffset({ ...short, duration: 60 }, 0)).toBeNull();
  });
});

describe("допоміжне", () => {
  it("дописує лише невідомі довжини", () => {
    const layers = [own("a", { duration: null }), own("b"), builtIn];
    expect(fillTrackDurations(layers, new Map([["a", 12], ["b", 99]]))).toEqual([own("a", { duration: 12 }), own("b"), builtIn]);
  });

  it("форматує час як m:ss", () => {
    expect(formatTrackTime(0)).toBe("0:00");
    expect(formatTrackTime(605.9)).toBe("10:05");
  });
});
