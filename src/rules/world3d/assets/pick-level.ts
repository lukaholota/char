import type { AssetLevel } from "./limits";

/// Відстань у розмірах моделі: статуя на майдані лишається докладною далі, ніж чашка на столі.
const [NEAR, MIDDLE, MARGIN, SMALLEST_M] = [4, 12, 1.15, 0.5];

const pickAt = (reach: number, margin: number): AssetLevel => (reach < NEAR * margin ? 0 : reach < MIDDLE * margin ? 1 : 2);

/// Рівень моделі за відстанню до камери; запас не дає їй миготіти на межі. known — рівень, що стоїть зараз.
export function pickLevel(distanceM: number, sizeM: number, known: AssetLevel | null, isLight: boolean): AssetLevel {
  const reach = distanceM / Math.max(sizeM, SMALLEST_M);
  const isStillGood = known !== null && known >= pickAt(reach, MARGIN) && known <= pickAt(reach, 1 / MARGIN);
  const level = isStillGood ? known : pickAt(reach, 1);
  return isLight && level === 0 ? 1 : level;
}
