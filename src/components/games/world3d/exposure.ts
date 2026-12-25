import { mixTriple, readGrey, type Sky } from "./atmosphere";

const EASE_RATE = 3.2;
/// Стільки світла має діставати підлога без ліхтаря, коли поверх зрізано: постать читається, а теплий вогонь лишається головним.
const VIEW_LIGHT = 0.48;
const MOST_FILL = 3;
/// Удень поруч сяє двір, і та сама підлога здається темнішою, ніж уночі.
const DAY_RISE = 0.8;
/// Нижче цього рівня постать тоне в темряві: згори гравець має впізнати її обличчя й одяг, очима героя темрява лишається темрявою.
const HERO_LIGHT = { above: 1.2, eyes: 0.2 };
const clamp = (value: number) => Math.min(1, Math.max(0, value));

type Sight = { sky: Pick<Sky, "at" | "isNight">; isUnderground: boolean; isInEyes: boolean; isSunken: boolean; open: number; glow: number };

/// Згори сцена має сталу витримку, щоб рух камери не блимав, і лише в льоху світлішає; очі героя звикають до темного залу й до вогню поруч.
export function findExposure({ sky, isUnderground, isInEyes, isSunken, open, glow }: Sight): number {
  const base = findBase(sky, isUnderground);
  const dusk = isUnderground || sky.isNight ? 0 : 1 - clamp(open);
  if (!isInEyes) return isSunken ? base * (1 + dusk * 0.6) : base;
  return (base * (1 + dusk * 1.1)) / (1 + Math.max(0, glow) * 1.3);
}

/// Частка неба для місць, де його не видно. Згори це показ для глядача, а не освітлення за правилами: темряву рахують із даних сцени.
export function findDeepFill(sky: Pick<Sky, "at" | "isNight" | "horizon" | "zenith" | "ambient">, { isUnderground, isWhole, daylight }: { isUnderground: boolean; isWhole: boolean; daylight: number }): number {
  if (isUnderground) return 1;
  const real = 0.055 + daylight * 0.13;
  const light = readGrey(mixTriple(sky.horizon, sky.zenith, 0.5)) * sky.ambient * findBase(sky, false);
  return isWhole ? real : Math.max(real, Math.min(MOST_FILL, (VIEW_LIGHT * (1 + DAY_RISE * daylight)) / light));
}

export const findHeroFill = (exposure: number, isInEyes: boolean) => (isInEyes ? HERO_LIGHT.eyes : HERO_LIGHT.above) / exposure;

/// Удень вогонь просто неба майже губиться, а під дахом світить далі.
export const findLampStrength = (daylight: number, open: number) => 1 - daylight * (0.5 + 0.47 * open);

/// Квадрат: горно за кілька кроків від вікна й опівдні лишається головним світлом кімнати, просто неба гасне так само.
export const findFlameStrength = (daylight: number, open: number) => findLampStrength(daylight, open * open);

const findBase = ({ at, isNight }: Pick<Sky, "at" | "isNight">, isUnderground: boolean) => (isUnderground ? 1.5 : isNight ? 2 : 2.1 - 0.95 * clamp(at / 26));

export const easeExposure = (now: number, goal: number, seconds: number) => goal + (now - goal) * Math.exp(-seconds * EASE_RATE);
