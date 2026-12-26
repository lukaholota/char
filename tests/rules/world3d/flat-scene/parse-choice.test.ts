import { describe, expect, it } from "vitest";
import { parseFlatRequest } from "@/rules/world3d/flat-scene/parse-choice";
import { FLAT_PLACES } from "@/rules/world3d/flat-scene/scene";
import { buildChoice } from "./helpers";

const requestId = "5e0f4c1a-3a55-4a51-9a0b-0d5a3f5b7c11";

describe("вибір майстра з діалогу", () => {
  it.each(FLAT_PLACES)("типовий вибір «%s» проходить без змін", (place) => {
    expect(parseFlatRequest({ requestId, choice: buildChoice(place) })).toEqual({ requestId, choice: buildChoice(place) });
  });
  it.each([
    { height: 1999 }, { height: 12_001 }, { height: 3000.5 }, { thickness: 99 }, { thickness: 1501 }, { material: "cloth" }, { ground: "lava" }, { place: "ship" },
    { widthFeet: 0 }, { widthFeet: 1e6 }, { aspect: 0 }, { aspect: Number.NaN }, { shownTo: "players" }, { script: "x" },
  ])("%j — ні", (patch) => {
    expect(parseFlatRequest({ requestId, choice: { ...buildChoice(), ...patch } })).toBeNull();
  });
  it("без ключа запиту чи з чужим шляхом у ньому — ні", () => {
    for (const bad of [undefined, "../../library/maps/forest", 7]) expect(parseFlatRequest({ requestId: bad, choice: buildChoice() })).toBeNull();
    expect(parseFlatRequest(null)).toBeNull();
    expect(parseFlatRequest({ requestId, choice: buildChoice(), sceneId: 1 })).toBeNull();
  });
});
