import { describe, expect, it, vi } from "vitest";
import { parseSignal } from "./game-session-signals";

vi.mock("@/server/db/game-sessions", () => ({ GAME_SESSION_SIGNAL_CHANNEL: "game_session" }));

describe("parseSignal", () => {
  it("читає звичайні сигнали й сигнал «кидає» з автором і видимістю", () => {
    expect(parseSignal(JSON.stringify({ s: 7, k: "roll" }))).toEqual({ sessionId: 7, wake: "roll" });
    expect(parseSignal(JSON.stringify({ s: 7, k: "rolling", u: 3, v: "GM" }))).toEqual({ sessionId: 7, wake: { rollerUserId: 3, visibility: "GM" } });
  });

  it("читає зміну вже записаного кидка", () => {
    expect(parseSignal(JSON.stringify({ s: 7, k: "changed", q: 41 }))).toEqual({ sessionId: 7, wake: { changedSeq: 41 } });
    expect(parseSignal(JSON.stringify({ s: 7, k: "changed" }))).toBeNull();
  });

  it("відкидає «кидає» без автора чи з чужою видимістю", () => {
    expect(parseSignal(JSON.stringify({ s: 7, k: "rolling", v: "PUBLIC" }))).toBeNull();
    expect(parseSignal(JSON.stringify({ s: 7, k: "rolling", u: 3, v: "ALL" }))).toBeNull();
    expect(parseSignal("not json")).toBeNull();
  });

  it("читає пінг зі сценою й точкою в межах мапи; без сцени чи координат відкидає", () => {
    expect(parseSignal(JSON.stringify({ s: 7, k: "ping", u: 3, c: 12, x: 0.25, y: 1.4 }))).toEqual({ sessionId: 7, wake: { pingerUserId: 3, sceneId: 12, at: { x: 0.25, y: 1 } } });
    expect(parseSignal(JSON.stringify({ s: 7, k: "ping", u: 3, x: 0.25, y: 0.5 }))).toBeNull();
    expect(parseSignal(JSON.stringify({ s: 7, k: "ping", u: 3, c: 12, x: "0.25", y: 0.5 }))).toBeNull();
  });

  it("читає живе перетягування з автором і сценою; кривий кадр відкидає", () => {
    expect(parseSignal(JSON.stringify({ s: 7, k: "drag", u: 3, c: 12, t: [{ key: "creature-5", x: 0.2, y: 0.3 }] }))).toEqual({ sessionId: 7, wake: { draggerUserId: 3, sceneId: 12, drags: [{ key: "creature-5", x: 0.2, y: 0.3 }] } });
    expect(parseSignal(JSON.stringify({ s: 7, k: "drag", u: 3, t: [{ key: "creature-5", x: 0.2, y: 0.3 }] }))).toBeNull();
    expect(parseSignal(JSON.stringify({ s: 7, k: "drag", u: 3, c: 12, t: [{ key: "wall-5", x: 0.2, y: 0.3 }] }))).toBeNull();
  });

  it("читає сигнал світу; прихований несе лише номери власників", () => {
    expect(parseSignal(JSON.stringify({ s: 7, k: "world", c: 12 }))).toEqual({ sessionId: 7, wake: { worldSceneId: 12, isGmOnly: false, ownerUserIds: [] } });
    expect(parseSignal(JSON.stringify({ s: 7, k: "world", c: 12, g: 1, o: [3, "4"] }))).toEqual({ sessionId: 7, wake: { worldSceneId: 12, isGmOnly: true, ownerUserIds: [3] } });
    expect(parseSignal(JSON.stringify({ s: 7, k: "world", g: 1 }))).toBeNull();
  });

  it("читає емоцію фігури, а невідому відкидає", () => {
    expect(parseSignal(JSON.stringify({ s: 7, k: "emote", c: 12, a: "hero:4", e: "bow" }))).toEqual({ sessionId: 7, wake: { actorKey: "hero:4", sceneId: 12, emote: "bow" } });
    expect(parseSignal(JSON.stringify({ s: 7, k: "emote", c: 12, a: "hero:4", e: "wink" }))).toBeNull();
    expect(parseSignal(JSON.stringify({ s: 7, k: "emote", c: 12, e: "bow" }))).toBeNull();
  });
});
