import { readFileSync } from "node:fs";
import type { BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { PROP_DRAWS } from "@/components/games/world3d/draw-props";
import { findStandInDraw } from "@/components/games/world3d/draw-stand-in";
import { createDice, MeshWriter } from "@/components/games/world3d/mesh-writer";
import type { Draw } from "@/components/games/world3d/prop-parts";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { openWholePack } from "./open-packs";

const SEEDS = [1, 2, 3];
const MODELS = Object.keys(WORLD_PROPS) as PropModel[];
const PACKS = ["decor", "structures"].flatMap((home) => Object.keys(JSON.parse(readFileSync(`public/world3d/${home}/manifest.json`, "utf8")).packs).map((pack) => [home, pack] as const));

/// Нуль чи NaN у нормалі шейдер перетворює на NaN у кадрі: предмет світиться білим із чорною дірою.
function countBrokenVertices(geometry: BufferGeometry) {
  const { position, normal } = geometry.attributes;
  let broken = 0;
  for (let at = 0; at < position.count; at += 1) {
    const length = Math.hypot(normal.getX(at), normal.getY(at), normal.getZ(at));
    const isSound = Math.abs(length - 1) <= 0.01 && [position.getX(at), position.getY(at), position.getZ(at)].every(Number.isFinite);
    if (!isSound) broken += 1;
  }
  return broken;
}

/// Кут, що стрибає з кінця кола на початок, стискає весь малюнок поверхні в одну смугу.
function findWidestStep({ attributes: { uv } }: BufferGeometry) {
  return Math.max(...Array.from({ length: uv.count / 3 }, (_, face) => [0, 1, 2].map((corner) => uv.getX(face * 3 + corner))).map((across) => Math.max(...across) - Math.min(...across)));
}

function drawGeometry(draw: Draw, seed: number, isLight: boolean) {
  const writer = new MeshWriter(isLight);
  draw(writer, createDice(seed), null, "green");
  return writer.vertexCount ? writer.build() : null;
}

describe("кожна вершина має скінченне місце й одиничну нормаль", () => {
  it.each([["high", false], ["light", true]] as const)("намальовані предмети й замінники, %s", (_, isLight) => {
    const broken = MODELS.flatMap((model) => ([["предмет", PROP_DRAWS[model]], ["замінник", findStandInDraw(model)]] as const)
      .flatMap(([kind, draw]) => (draw ? SEEDS.map((seed) => ({ kind, geometry: drawGeometry(draw, seed, isLight) })) : []))
      .flatMap(({ kind, geometry }) => { const count = geometry ? countBrokenVertices(geometry) : 0; return count ? [`${model}, ${kind}: ${count}`] : []; }));
    expect(broken).toEqual([]);
  });

  it.each(PACKS)("пакет %s/%s, усі рівні й рухомі частини", (home, pack) => {
    const broken = [...openWholePack(`public/world3d/${home}`, pack)].flatMap(([name, { levels, pieces }]) => [levels, ...Object.values(pieces).map((piece) => piece.levels)]
      .flatMap((family) => family.map((geometry, level) => ({ level, count: countBrokenVertices(geometry!) })))
      .filter(({ count }) => count).map(({ level, count }) => `${name}, рівень ${level}: ${count}`));
    expect(broken).toEqual([]);
  });
});

it.each(SEEDS.flatMap((seed) => [[seed, false], [seed, true]] as const))("малюнок стога рівний там, де коло замикається, зерно %i, light: %s", (seed, isLight) => {
  expect(findWidestStep(drawGeometry(PROP_DRAWS.hayStack!, seed, isLight)!)).toBeLessThan(1);
});
