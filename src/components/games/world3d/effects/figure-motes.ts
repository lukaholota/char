import { MathUtils, Vector3, type Color } from "three";
import type { EffectShow, EffectStage } from "./effect-stage";

export type FigureLines = { width: number; points: [Vector3, Vector3, Vector3, Vector3] }[];
type FigureLife = { place: (seconds: number) => FigureLines; foot: Vector3; size: number; when: number; lasts: number; formsIn: number; core: Color; body: Color };

const DUST = 0.03;
const SCATTERS_AT = 0.68;

/// Постать збирається з порошинок, що злітають від підлоги, поки стоїть — куриться, а в кінці розсипається. Біля підніжжя кружляють жаринки.
export function swarmFigure(stage: EffectStage, show: EffectShow, life: FigureLife) {
  const count = Math.round(MathUtils.clamp(life.size * 48, 16, 40) * (stage.base.quality === "light" ? 0.4 : 1));
  gatherMotes(stage, show, life, count);
  shedMotes(stage, show, life, Math.ceil(count / 3));
  scatterMotes(stage, show, life, Math.ceil(count * 0.7));
  circleFoot(stage, show, life, Math.ceil(count / 3));
}

function gatherMotes({ sparks }: EffectStage, { roll }: EffectShow, { place, foot, size, when, formsIn, core, body }: FigureLife, count: number) {
  const lines = place(formsIn);
  for (let index = 0; index < count; index += 1) {
    const to = pickPoint(lines, index, roll());
    const [turn, reach] = [roll() * Math.PI * 2, (0.2 + size * 0.6) * Math.sqrt(roll())];
    const way = [foot.x + Math.cos(turn) * reach - to.x, foot.y - to.y, foot.z + Math.sin(turn) * reach - to.z] as const;
    sparks.throw({ at: to, way, bornAt: when, lasts: formsIn * (0.7 + roll() * 0.5), size: DUST * (0.8 + roll()), pull: 2.4, limit: 99, seed: roll(), move: 2, glow: 5 }, index % 2 ? core : body);
  }
}

function shedMotes({ sparks }: EffectStage, { roll }: EffectShow, { place, when, lasts, formsIn, core }: FigureLife, count: number) {
  const lines = place(formsIn);
  for (let index = 0; index < count; index += 1) {
    const way = [(roll() - 0.5) * 0.5, 0.3 + roll() * 0.6, (roll() - 0.5) * 0.5] as const;
    sparks.throw({ at: pickPoint(lines, index * 3, roll()), way, bornAt: when + formsIn + roll() * lasts * 0.4, lasts: 0.5 + roll() * 0.5, size: DUST * (0.6 + roll()), pull: -0.5, limit: 99, seed: roll(), move: 0, glow: 4 }, core);
  }
}

function scatterMotes({ sparks }: EffectStage, { roll }: EffectShow, { place, size, when, lasts, core, body }: FigureLife, count: number) {
  const lines = place(lasts * SCATTERS_AT);
  const middle = lines.reduce((sum, { points }) => sum.add(points[0]).add(points[3]), new Vector3()).divideScalar(lines.length * 2);
  for (let index = 0; index < count; index += 1) {
    const at = pickPoint(lines, index, roll());
    const way = at.clone().sub(middle).multiplyScalar(1.6 / Math.max(0.4, size));
    sparks.throw({ at, way: [way.x, way.y + 0.4 + roll() * 0.6, way.z], bornAt: when + lasts * (SCATTERS_AT + roll() * 0.14), lasts: 0.45 + roll() * 0.5, size: DUST * (0.8 + roll()), pull: 1.6, limit: 99, seed: roll(), move: 0, glow: 5 }, index % 3 ? body : core);
  }
}

function circleFoot({ sparks }: EffectStage, { roll }: EffectShow, { foot, size, when, lasts, body }: FigureLife, count: number) {
  for (let index = 0; index < count; index += 1) {
    const way = [0.18 + size * (0.45 + roll() * 0.25), 0.05 + roll() * 0.16, 1.4 + roll() * 1.6] as const;
    sparks.throw({ at: foot, way, bornAt: when + roll() * lasts * 0.35, lasts: lasts * (0.4 + roll() * 0.25), size: DUST * (1 + roll()), pull: -0.05, limit: 99, seed: roll(), move: 1, glow: 4 }, body);
  }
}

function pickPoint(lines: FigureLines, index: number, along: number): Vector3 {
  const [a, b, c, d] = lines[index % lines.length].points;
  const back = 1 - along;
  return new Vector3().addScaledVector(a, back ** 3).addScaledVector(b, 3 * back * back * along).addScaledVector(c, 3 * back * along * along).addScaledVector(d, along ** 3);
}
