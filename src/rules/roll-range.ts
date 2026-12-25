/// Куди дістає кидок, у футах: reach — удар зблизька чи дотик, normal і long — постріл або кинута зброя.
export type RollRange = { reachFeet: number | null; normalFeet: number | null; longFeet: number | null };

const REACH_FEET = 5;
const LONG_REACH_FEET = 10;
const FEET_PER_MILE = 5280;

export const findWeaponReachFeet = (properties: readonly string[]) => (properties.includes("REACH") ? LONG_REACH_FEET : REACH_FEET);

/// shot — дальність із картки зброї, вже з налаштуваннями рядка й предмета. null — дальність невідома.
export function findWeaponRollRange(weapon: { properties: readonly string[]; isRanged: boolean } | null | undefined, shot: { normal: number; long: number | null } | null): RollRange | null {
  const reachFeet = weapon && !weapon.isRanged ? findWeaponReachFeet(weapon.properties) : null;
  if (reachFeet === null && !shot) return null;
  return { reachFeet, normalFeet: shot?.normal ?? null, longFeet: shot?.long ?? null };
}

/// «На себе» без розміру — null: такі закляття бʼють тим, що вже влучило, і власної дальності до цілі не мають.
export function parseSpellRange(text: string | null | undefined): RollRange | null {
  const range = (text ?? "").trim().toLowerCase();
  if (range.startsWith("дотик")) return { reachFeet: REACH_FEET, normalFeet: null, longFeet: null };
  const feet = findFeet(range);
  if (feet === null) return null;
  return range.startsWith("на себе") ? { reachFeet: feet, normalFeet: null, longFeet: null } : { reachFeet: null, normalFeet: feet, longFeet: null };
}

/// «Кидок дальньої атаки: +4, дистанція 30/120 фт. Влучання: …» зі статблоку. Інколи перекладено «дальньої атаки, досяжність 60 фт» — це теж постріл.
export function parseAttackRange(text: string): RollRange | null {
  const attack = text.match(/((?:ближн|дальн)[^:<.]{0,40}атак[аи][^:<.]{0,30}):([\s\S]*?)(?=влучання:|$)/iu);
  if (!attack) return null;
  const [, kind, distance] = attack;
  const isMelee = /ближн/iu.test(kind);
  const pair = distance.match(/(\d+)\s*\/\s*(\d+)\s*фт/u);
  const shot = pair ?? distance.match(/(?:дистанція|дальність)\s+(\d+)\s*фт/iu) ?? (isMelee ? null : distance.match(/досяжність\s+(\d+)\s*фт/iu));
  const reach = isMelee ? distance.match(/досяжність\s+(\d+)\s*фт/iu) : null;
  if (!shot && !reach) return null;
  return { reachFeet: reach ? Number(reach[1]) : null, normalFeet: shot ? Number(shot[1]) : null, longFeet: pair ? Number(pair[2]) : null };
}

function findFeet(range: string): number | null {
  const match = range.match(/(\d+)[\s-]*(фут|мил)/);
  return match ? Number(match[1]) * (match[2] === "мил" ? FEET_PER_MILE : 1) : null;
}
