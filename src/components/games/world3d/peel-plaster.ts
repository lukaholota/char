import type { Mason } from "./build-masonry";
import { mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";

export const CLAY: Tint = [1.25, 1.02, 0.8];
/// x, y — середина плями; half, high — її пів ширини й пів висоти; from, to, low, top — межі стіни, за які пляма не виходить.
export type Peel = { from: number; to: number; low: number; top: number; x: number; y: number; half: number; high: number; z: number; yaw: number };

/// Тиньк відпав: рваний край із товщиною, глина в глибині й лоза, на якій вона тримається.
export function peelPlaster({ writer, dice }: Pick<Mason, "writer" | "dice">, { from: start, to: end, low, top, x, y, half, high, z, yaw }: Peel) {
  const count = Math.round((writer.isLight ? 9 : 17) + half * (writer.isLight ? 4 : 13));
  const [twist, bulge] = [dice.roll() * 7, dice.roll() * 7];
  const rim = Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2;
    return { across: Math.cos(angle), up: Math.sin(angle), reach: dice.between(0.84, 1.08) * (0.86 + Math.sin(angle * 2 + twist) * 0.07 + Math.sin(angle * 5 + bulge) * 0.09 + Math.sin(angle * 8 + twist * 3) * 0.07) };
  });
  const [least, most] = Math.abs(yaw) > 1 ? [x - end, x - start] : [start - x, end - x];
  const place = (index: number, grow: number, out: number): [number, number, number] => {
    const { across, up, reach } = rim[index % count];
    const along = across * (half * reach + grow);
    return [Math.min(most, Math.max(least, along)), Math.min(top - y, Math.max(low - y, up * (high * reach + grow))), out];
  };
  const damp = dice.between(0.62, 0.86);
  writer.at(x, y, z, () => {
    for (let index = 0; index < count; index += 1) {
      const next = index + 1;
      writer.use({ layer: "earth", tint: mixTint(CLAY, damp * dice.between(0.9, 1.08)) });
      writer.triangle([0, 0, 0.004], place(index, 0, 0.004), place(next, 0, 0.004));
      writer.use({ layer: "plaster", tint: mixTint([1, 0.97, 0.9], dice.between(0.6, 0.74)) });
      writer.quad(place(index, 0, 0.003), place(index, 0.008, 0.017), place(next, 0.008, 0.017), place(next, 0, 0.003));
      writer.quad(place(index, 0.008, 0.017), place(index, 0.03, 0), place(next, 0.03, 0), place(next, 0.008, 0.017));
    }
    for (let up = Math.max(low - y + 0.05, -high * 0.5); up < Math.min(top - y - 0.05, high * 0.5); up += dice.between(0.07, 0.13)) {
      if (dice.roll() < 0.25) continue;
      const reach = half * 0.5 * Math.sqrt(1 - (up / high) ** 2);
      const [from, to, lean] = [-reach * dice.between(0.35, 1), reach * dice.between(0.35, 1), dice.between(-0.015, 0.015)];
      layLath(writer, dice, from, to, up, lean);
    }
  }, yaw);
}

/// Прут плетива: дві грані дахом, відкритим до глядача.
function layLath(writer: MeshWriter, dice: Dice, from: number, to: number, y: number, lean: number) {
  writer.use({ layer: "darkwood", tint: mixTint([1.35, 1.2, 1], dice.between(0.75, 1.15)) });
  for (const side of [-1, 1] as const) {
    const back = y + side * 0.017;
    const line = [[from, back - lean, 0.004], [to, back + lean, 0.004], [to, y + lean, 0.02], [from, y - lean, 0.02]] as const;
    if (side < 0) writer.quad(line[0], line[1], line[2], line[3]);
    else writer.quad(line[3], line[2], line[1], line[0]);
  }
}

/// findRoom — скільки стіни під верхом до найближчого прорізу; lowEnds — з яких кінців сусідній щабель нижчий: на вільному розі тиньк відпав найбільше.
export type Crumble = { from: number; to: number; top: number; lowEnds: readonly [boolean, boolean]; findRoom: (x: number) => number; z: number; yaw: number };

/// Під зламаним верхом тиньку немає: рваний край то сповзає до середини стіни, то тримається під самим щаблем.
export function crumblePlaster({ writer, dice }: Pick<Mason, "writer" | "dice">, { from, to, top, lowEnds, findRoom, z, yaw }: Crumble) {
  const isBack = Math.abs(yaw) > 1;
  const [start, end] = isBack ? [-to, -from] : [from, to];
  const [startsLow, endsLow] = isBack ? [lowEnds[1], lowEnds[0]] : lowEnds;
  const waves = ([[1.9, 0.2], [0.8, 0.13], [0.31, 0.06]] as const).map(([length, high]) => ({ pace: (Math.PI * 2) / (length * dice.between(0.8, 1.25)), high, shift: dice.roll() * 7 }));
  const base = dice.between(0.16, 0.4);
  const findDepth = (x: number) => {
    const corner = Math.max(startsLow ? Math.exp(-(x - start) / 0.28) : 0, endsLow ? Math.exp(-(end - x) / 0.28) : 0);
    return Math.min(findRoom(isBack ? -x : x), Math.max(0.05, base + corner * 0.45 + waves.reduce((sum, { pace, high, shift }) => sum + Math.sin(x * pace + shift) * high, 0)));
  };
  const count = Math.max(2, Math.round((end - start) / (writer.isLight ? 0.24 : 0.1)));
  const edge = Array.from({ length: count + 1 }, (_, index) => {
    const x = start + ((end - start) * index) / count;
    return { x, depth: findDepth(x) * dice.between(0.9, 1.1), lip: dice.between(0.01, 0.034) };
  });
  const damp = dice.between(0.62, 0.86);
  writer.at(0, top, z, () => {
    for (let index = 0; index < count; index += 1) {
      const [left, right] = [edge[index], edge[index + 1]];
      writer.use({ layer: "earth", tint: mixTint(CLAY, damp * dice.between(0.9, 1.08)) });
      writer.quad([left.x, -left.depth, 0.004], [right.x, -right.depth, 0.004], [right.x, 0, 0.004], [left.x, 0, 0.004]);
      writer.use({ layer: "plaster", tint: mixTint([1, 0.97, 0.9], dice.between(0.6, 0.74)) });
      writer.quad([left.x, -left.depth - 0.008, 0.017], [right.x, -right.depth - 0.008, 0.017], [right.x, -right.depth, 0.003], [left.x, -left.depth, 0.003]);
      writer.quad([left.x, -left.depth - left.lip, 0], [right.x, -right.depth - right.lip, 0], [right.x, -right.depth - 0.008, 0.017], [left.x, -left.depth - 0.008, 0.017]);
    }
    for (let down = dice.between(0.05, 0.1); down < 0.95; down += dice.between(0.08, 0.13))
      for (let x = start + dice.between(0, 0.3), wide = 0; x < end; x += wide + dice.between(0.02, 0.3)) {
        wide = dice.between(0.2, 0.7);
        const right = Math.min(end, x + wide);
        if ([x, (x + right) / 2, right].every((spot) => findDepth(spot) > down + 0.05)) layLath(writer, dice, x, right, -down, dice.between(-0.012, 0.012));
      }
  }, yaw);
}
