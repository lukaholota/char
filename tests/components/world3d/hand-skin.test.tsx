import { expect, it, vi } from "vitest";
import { loadHeroLibrary, type HeroCore } from "@/components/games/world3d/hero/hero-library";
import { loadSkinMaps } from "@/components/games/world3d/hero/hero-textures";
import { readFigure } from "./hero-bench";

/// Частка ваги, яка може перейти до інших кісток між сусідніми точками: понад половину складка вже рветься.
const MOST_JUMP = 0.5;
const FINGER = /^(thumb|index|middle|ring|pinky)_/;

it("шкіра між пальцями не рветься: сусідні точки тримаються схожих кісток", async () => {
  const core = await loadCore();
  expect(findWidestJump(core)).toBeLessThan(MOST_JUMP);
});

it("кожен трикутник шкіри бере фарбу з однієї карти: або тіла, або кисті", async () => {
  const { index, uvs } = await loadCore();
  const isHand = Array.from(index, (corner) => uvs[corner * 2] >= 0x8000);
  const faces = Array.from({ length: isHand.length / 3 }, (_, face) => isHand.slice(face * 3, face * 3 + 3));
  expect(faces.filter((face) => new Set(face).size > 1)).toHaveLength(0);
  expect(faces.filter(([hand]) => hand).length).toBeGreaterThan(1000);
});

it("карти кисті йдуть одразу за картами тіла", async () => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return new Response(null, { status: 404 });
  });
  await loadSkinMaps("", "-512").catch(() => null);
  vi.unstubAllGlobals();
  expect(asked).toEqual(["body", "hand"].flatMap((part) => ["tone", "finish", "normal"].map((name) => `/skin-${part}-${name}-512.webp`)));
});

async function loadCore(): Promise<HeroCore> {
  vi.stubGlobal("fetch", readFigure);
  const { core } = await loadHeroLibrary("/world3d/figures");
  vi.unstubAllGlobals();
  return core;
}

function findWidestJump({ bones, boneIds, boneShares, corners, index }: HeroCore): number {
  const readShares = (point: number) => {
    const shares = new Map<number, number>();
    for (let at = point * 4; at < point * 4 + 4; at += 1) if (boneShares[at]) shares.set(boneIds[at], (shares.get(boneIds[at]) ?? 0) + boneShares[at] / 255);
    return shares;
  };
  let widest = 0;
  for (let at = 0; at < index.length; at += 1) {
    const next = at % 3 === 2 ? at - 2 : at + 1;
    const [one, other] = [readShares(corners[index[at]]), readShares(corners[index[next]])];
    const touched = [...new Set([...one.keys(), ...other.keys()])];
    if (!touched.some((bone) => FINGER.test(bones[bone].name))) continue;
    widest = Math.max(widest, touched.reduce((sum, bone) => sum + Math.abs((one.get(bone) ?? 0) - (other.get(bone) ?? 0)), 0) / 2);
  }
  return widest;
}
