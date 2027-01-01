import { MathUtils } from "three";
import { loft, type Corner, type Dye, type Ring, type Spot } from "./grown-bodies";

/// Плавний рух між ключами [частка часу, значення].
export const track = (...keys: readonly (readonly [time: number, value: number])[]) => (time: number) =>
  keys.slice(1).reduce((value, [until, next], at) => value + (next - keys[at][1]) * MathUtils.smoothstep(time, keys[at][0], until), keys[0][1]);

/// Поштовх, що спалахує в мить at і згасає за long.
export const findPush = (time: number, at: number, long: number) => (time <= at || time >= at + long ? 0 : Math.sin(Math.PI * ((time - at) / long) ** 0.6));

export const growBall = (bone: number, [x, y, z]: Spot, wide: number, tall: number, deep: number, dye: Dye, sides = 9): Corner[] =>
  loft([-0.99, -0.8, -0.4, 0.1, 0.55, 0.85, 0.99].map((up): Ring => ({ at: [x, y + up * tall, z], wide: wide * Math.sqrt(1 - up * up), deep: deep * Math.sqrt(1 - up * up), bone })), { dye, sides });
