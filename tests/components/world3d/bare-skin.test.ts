import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { WARDROBE, readPart, type WearPart, type WearSlot } from "@/rules/world3d/heroes/wardrobe";
import { listHoles, loadHeadHides, loadMannequins, loadWear, markIds, measureDarkShoulders, readPublic } from "./bare-skin";

const SMALLEST_HOLE = 10;
/// Діри, які є в чинних речах: найбільша площа в см². Полагодив — прибери рядок.
const KNOWN_HOLES: Record<string, number> = {
};

const listParts = (slot: WearSlot) => (Object.keys(WARDROBE) as WearPart[]).filter((part) => readPart(part).slot === slot);
const listOutfits = () => listParts("torso").flatMap((torso) => listParts("feet").flatMap((feet) => (readPart(torso).closesLegs ? [null] : listParts("legs")).map((legs) => ({ torso, legs, feet }))));

let mannequins: Awaited<ReturnType<typeof loadMannequins>>;
let head: Uint8Array;
beforeAll(async () => {
  vi.stubGlobal("fetch", readPublic);
  mannequins = await loadMannequins();
  head = markIds(await loadHeadHides(), mannequins.library.core.spots.length / 3);
}, 60_000);
afterAll(() => vi.unstubAllGlobals());

describe.each(["male", "female"] as const)("тіло %s без наручів, рукавиць і шолома", (figure) => {
  it.each([0, 1, 2, 3])("рівень %i: під одягом не зникає шкіра, якої він не закриває", async (detail) => {
    const { library, dress } = mannequins;
    const { body, findCovered } = dress(figure);
    const parts = new Map(await Promise.all([...listParts("torso"), ...listParts("legs"), ...listParts("feet")].map(async (part) => {
      const pack = await loadWear(part, detail);
      return [part, { hides: markIds(pack.read("hides"), head.length), covers: findCovered(pack) }] as const;
    })));
    const holes = listOutfits().flatMap(({ torso, legs, feet }) => {
      const worn = [torso, legs, feet].flatMap((part) => (part ? [parts.get(part)!] : []));
      return listHoles(library, body.spots, [head, ...worn.map(({ hides }) => hides)], [head, ...worn.map(({ covers }) => covers)])
        .map(({ area, middle }) => ({ area, name: Math.abs(middle.x) > 0.3 ? `${torso}: руки` : middle.y < 0.7 ? `${legs} + ${feet}: ноги` : `${torso}: тулуб` }));
    });
    expect(new Set(holes.filter(({ area, name }) => area > (KNOWN_HOLES[name] ?? SMALLEST_HOLE)).map(({ area, name }) => `${name}, ${area.toFixed()} см²`))).toEqual(new Set());
  }, 240_000);
});

it.each([1, 2, 3])("жилет слідопита, рівень %i: на плечі не проступає шкіра, запечена під накладкою", async (detail) => {
  expect(measureDarkShoulders(await loadWear("ranger-jerkin", detail))).toBeLessThan(1);
}, 60_000);
