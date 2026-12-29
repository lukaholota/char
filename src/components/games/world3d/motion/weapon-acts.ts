import type { HeroGear, HeroItem } from "@/rules/world3d/heroes/items";
import { ACTS, type Act, type ActName } from "./hero-acts";
import type { Side } from "./hero-rig";
import type { ClipName } from "./motion-clips";

/// Як саме ця зброя стоїть і бʼє; acts заміняють загальні рухи лише для неї. keepsArms — частка, з якою руки тримають стійку на ходу.
export type Arms = { stance: ClipName; keepsArms: number; holds: Record<Side, boolean>; acts: Partial<Record<ActName, Act>> };

const [BOTH, RIGHT, LEFT] = [{ l: true, r: true }, { l: false, r: true }, { l: true, r: false }];
const strikeAll = (strike: Act) => ({ slash: strike, cut: strike, chop: strike, bash: strike });
/// На скільки довжин ноги зброя дістає далі за кулак.
const LONGER: Partial<Record<HeroItem, number>> = { dagger: 0.2, axe: 0.35, hammer: 0.35, mace: 0.35, staff: 0.5, sword: 0.57, rapier: 0.57, greatsword: 0.8 };
const lengthen = (strike: Act & { reach: number }, item: HeroItem): Act => ({ ...strike, reach: strike.reach + (LONGER[item] ?? 0) });
/// Дробильну шкоду завдає сама зброя, навіть коли в лівій руці щит.
function strikeWith(item: HeroItem) {
  const [slash, cut, chop] = [ACTS.slash, ACTS.cut, ACTS.chop].map((strike) => lengthen(strike, item));
  return { slash, cut, chop, bash: chop };
}
const CLEAVE: Act = { clips: ["cleave"], contact: 0.6 / 1.45, grips: true, armed: true, reach: 1.73 };
const THRUST: Act = { clips: ["thrust"], contact: 0.56 / 1.2, armed: true, reach: 1.5 };
const STAFF_STRIKE: Act = { clips: ["staffStrike"], contact: 0.55 / 1.25, grips: true, armed: true, reach: 1.17 };
const JAB: Act = { ...ACTS.punch, armed: true };
const TWIN_STRIKE = { clips: ["twinSlash"], contact: 0.42 / 1.3, armed: true, reach: 0.53 } satisfies Act;

const TWO_HANDED: Partial<Record<HeroItem, Arms>> = {
  greatsword: { stance: "greatReady", keepsArms: 0.85, holds: BOTH, acts: strikeAll(CLEAVE) },
  spear: { stance: "spearReady", keepsArms: 0.85, holds: BOTH, acts: { ...strikeAll({ ...THRUST, grips: true }), bash: { ...THRUST, grips: true } } },
  staff: { stance: "staffReady", keepsArms: 0.85, holds: BOTH, acts: { ...strikeAll(STAFF_STRIKE), bash: STAFF_STRIKE, cast: { clips: ["invoke"], contact: 0.86 / 1.55, armed: true } } },
  crossbow: { stance: "crossbowReady", keepsArms: 0.85, holds: BOTH, acts: { shoot: { clips: ["snapShot"], contact: 0.62 / 1.3, grips: true, armed: true } } },
  bow: { stance: "bowReady", keepsArms: 0.7, holds: LEFT, acts: { shoot: { clips: ["loose"], contact: 0.92 / 1.65, armed: true, string: [0.25, 0.92] } } },
};
const SHIELD_BLOCK: Act = { clips: ["shieldBlock"], contact: 0.3 / 0.95, armed: true };
/// shortcut: удар самим щитом по діагоналі не дістає 0,21 м у людини, 0,28 у дворфа, 0,39 у півзростка; довший крок — коли ноги встигатимуть за 0,6 с.
const SHIELD_BASH: Act = { ...ACTS.bash, contact: 0.55, armed: true, reach: 0.52 };
const SHIELDED: Arms = { stance: "shieldGuard", keepsArms: 0.55, holds: BOTH, acts: { block: SHIELD_BLOCK } };

/// Дістати й прибрати — той самий рух: рука тягнеться до місця, і саме тоді річ переходить у неї чи з неї.
const DRAWS = {
  hip: { clips: ["drawHip"], contact: 0.36 / 0.8, onlyArms: true }, back: { clips: ["drawBack"], contact: 0.42 / 0.95, onlyArms: true }, bow: { clips: ["drawBow"], contact: 0.42 / 0.95, onlyArms: true },
} satisfies Record<string, Act>;
export const findDraw = ({ main }: HeroGear): Act | null =>
  !main || main === "staff" || main === "spear" ? null : main === "bow" ? DRAWS.bow : TWO_HANDED[main] ? DRAWS.back : DRAWS.hip;

export const isOneHanded = (item: HeroItem | null) => item !== null && item !== "shield" && item !== "lute" && !TWO_HANDED[item];
/// Другу зброю беруть у ліву руку, лише коли права теж тримає одноручну.
export const isTwin = ({ main, off }: HeroGear) => isOneHanded(main) && isOneHanded(off);
/// Обидві долоні на одному держаку, поки ліва не зайнята щитом.
export const usesBothHands = ({ main, off }: HeroGear) => main !== null && off !== "shield" && Boolean(TWO_HANDED[main]) && main !== "bow";

export function findArms(gear: HeroGear): Arms {
  const { main, off } = gear;
  if (!main || main === "lute" || main === "shield") return { stance: off === "shield" ? "shieldGuard" : "fistsReady", keepsArms: 0.55, holds: BOTH, acts: { ...strikeAll(JAB), ...(off === "shield" && { ...SHIELDED.acts, bash: SHIELD_BASH }) } };
  if (off === "shield" && main !== "bow" && main !== "crossbow") return main === "spear" ? { ...SHIELDED, acts: { ...SHIELDED.acts, ...strikeAll(THRUST) } } : { ...SHIELDED, acts: { ...SHIELDED.acts, ...strikeWith(main) } };
  return TWO_HANDED[main] ?? (isTwin(gear) ? { stance: "twinReady", keepsArms: 0.7, holds: BOTH, acts: strikeAll(lengthen(TWIN_STRIKE, main)) } : { stance: "guard", keepsArms: 0.55, holds: RIGHT, acts: strikeWith(main) });
}
