import type { HeroGear, HeroItem } from "@/rules/world3d/heroes/items";
import { ACTS, type Act, type ActName } from "./hero-acts";
import type { Side } from "./hero-rig";
import type { ClipName } from "./motion-clips";

/// Як саме ця зброя стоїть і бʼє; acts заміняють загальні рухи лише для неї. keepsArms — частка, з якою руки тримають стійку на ходу.
export type Arms = { stance: ClipName; keepsArms: number; holds: Record<Side, boolean>; acts: Partial<Record<ActName, Act>> };

const [BOTH, RIGHT, LEFT] = [{ l: true, r: true }, { l: false, r: true }, { l: true, r: false }];
const strikeAll = (strike: Act) => ({ slash: strike, cut: strike, chop: strike });
const CLEAVE: Act = { clips: ["cleave"], contact: 0.6 / 1.45, grips: true, armed: true };
const THRUST: Act = { clips: ["thrust"], contact: 0.56 / 1.2, armed: true };
const STAFF_STRIKE: Act = { clips: ["staffStrike"], contact: 0.55 / 1.25, grips: true, armed: true };
const JAB: Act = { ...ACTS.punch, armed: true };

const TWO_HANDED: Partial<Record<HeroItem, Arms>> = {
  greatsword: { stance: "greatReady", keepsArms: 0.85, holds: BOTH, acts: strikeAll(CLEAVE) },
  spear: { stance: "spearReady", keepsArms: 0.85, holds: BOTH, acts: { ...strikeAll({ ...THRUST, grips: true }), bash: { ...THRUST, grips: true } } },
  staff: { stance: "staffReady", keepsArms: 0.85, holds: BOTH, acts: { ...strikeAll(STAFF_STRIKE), bash: STAFF_STRIKE, cast: { clips: ["invoke"], contact: 0.86 / 1.55, armed: true } } },
  crossbow: { stance: "crossbowReady", keepsArms: 0.85, holds: BOTH, acts: { shoot: { clips: ["snapShot"], contact: 0.62 / 1.3, grips: true, armed: true } } },
  bow: { stance: "bowReady", keepsArms: 0.7, holds: LEFT, acts: { shoot: { clips: ["loose"], contact: 0.92 / 1.65, armed: true, string: [0.25, 0.92] } } },
};
const TWIN: Arms = { stance: "twinReady", keepsArms: 0.7, holds: BOTH, acts: strikeAll({ clips: ["twinSlash"], contact: 0.42 / 1.3, armed: true }) };
const SHIELD_BLOCK: Act = { clips: ["shieldBlock"], contact: 0.3 / 0.95, armed: true };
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
  if (!main || main === "lute" || main === "shield") return { stance: off === "shield" ? "shieldGuard" : "fistsReady", keepsArms: 0.55, holds: BOTH, acts: { ...(off === "shield" && SHIELDED.acts), ...strikeAll(JAB) } };
  if (off === "shield" && main !== "bow" && main !== "crossbow") return main === "spear" ? { ...SHIELDED, acts: { ...SHIELDED.acts, ...strikeAll(THRUST) } } : SHIELDED;
  return TWO_HANDED[main] ?? (isTwin(gear) ? TWIN : { stance: "guard", keepsArms: 0.55, holds: RIGHT, acts: {} });
}
