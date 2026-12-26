import type { RollRange } from "@/rules/roll-range";
import type { Ruleset } from "@/rules/types";
import { isWithinFeet, type AimLine, type Cover } from "./aim-line";

export type AimAsk = {
  ruleset: Ruleset;
  /// attack — кидок к20 по КБ; save — ряткидок цілі; other — шкода чи лікування без кидка.
  kind: "attack" | "save" | "other";
  isDexteritySave: boolean;
  range: RollRange | null;
  line: AimLine;
  attacker: readonly string[];
  target: readonly string[];
  isFoeAdjacent: boolean;
};
export const COVER_NAMES: Record<Cover, string | null> = { none: null, half: "половинне укриття", threeQuarters: "три чверті укриття", total: "повне укриття" };
export type ReachVerdict = "melee" | "ranged" | "long" | "beyond" | "unknown";
export type AimNotes = { reach: ReachVerdict; coverBonus: number; advantages: string[]; disadvantages: string[]; warnings: string[] };

const COVER_BONUS: Record<Cover, number> = { none: 0, half: 2, threeQuarters: 5, total: 0 };
const CLOSE_FEET = 5;
const HELPLESS = ["paralyzed", "unconscious"];
const OPEN_TARGET: Record<string, string> = { blinded: "ціль засліплена", paralyzed: "ціль паралізована", petrified: "ціль окамʼяніла", restrained: "ціль скована", stunned: "ціль приголомшена", unconscious: "ціль непритомна" };
const WEAK_ATTACKER: Record<string, string> = { blinded: "нападник засліплений", poisoned: "нападник отруєний", prone: "нападник повалений", restrained: "нападник скований", frightened: "нападник наляканий — доки бачить джерело страху" };

/// Лише підказки: чинність удару, перевагу й укриття вирішує стіл.
export function describeAim(ask: AimAsk): AimNotes {
  const { line, kind, isDexteritySave } = ask;
  const reach = findReach(ask);
  const isCoverCounted = kind === "attack" || (kind === "save" && isDexteritySave);
  const modes = kind === "attack" ? listModes(ask, reach) : { advantages: [], disadvantages: [] };
  return { reach, coverBonus: isCoverCounted ? COVER_BONUS[line.cover] : 0, ...modes, warnings: listWarnings(ask, reach) };
}

function findReach({ range, line }: AimAsk): ReachVerdict {
  if (!range) return "unknown";
  if (range.reachFeet !== null && isWithinFeet(line.gapMm, range.reachFeet)) return "melee";
  if (range.normalFeet !== null && isWithinFeet(line.gapMm, range.normalFeet)) return "ranged";
  return range.longFeet !== null && isWithinFeet(line.gapMm, range.longFeet) ? "long" : "beyond";
}

function listModes({ ruleset, line, attacker, target, isFoeAdjacent }: AimAsk, reach: ReachVerdict): Pick<AimNotes, "advantages" | "disadvantages"> {
  const isClose = isWithinFeet(line.gapMm, CLOSE_FEET);
  const isProne = target.includes("prone");
  const advantages = [
    ...listNamed(OPEN_TARGET, target),
    isProne && isClose && "ціль повалена, до неї крок",
    attacker.includes("invisible") && "нападника не видно",
  ];
  const disadvantages = [
    reach === "long" && "далі за звичайну дальність",
    (reach === "ranged" || reach === "long") && isFoeAdjacent && "ворог поруч заважає стріляти",
    isProne && !isClose && "ціль повалена, до неї далеко",
    (target.includes("invisible") || (!line.isSeen && !line.isBehindMerlon)) && "цілі не видно",
    ...listNamed(WEAK_ATTACKER, attacker),
    ruleset === "RULES_2024" && attacker.includes("grappled") && "нападника схопили — крім атак по тому, хто тримає",
  ];
  return { advantages: advantages.filter(isText), disadvantages: disadvantages.filter(isText) };
}

function listWarnings({ kind, line, target, attacker }: AimAsk, reach: ReachVerdict): string[] {
  return [
    line.cover === "total" && explainTotalCover(line),
    kind !== "attack" && line.cover !== "total" && !line.isSeen && "цілі не видно",
    kind === "attack" && isWithinFeet(line.gapMm, CLOSE_FEET) && reach !== "beyond" && target.some((condition) => HELPLESS.includes(condition)) && "влучання зблизька критичне — подвойте кубики шкоди",
    attacker.includes("charmed") && "нападник причарований — того, хто причарував, бити не можна",
  ].filter(isText);
}

function explainTotalCover({ isBehindMerlon, isBehindGlass, isSeen }: AimLine): string {
  if (isBehindMerlon) return "зубець закриває ціль — ступіть до проміжку";
  return isSeen && isBehindGlass ? "ціль видно, але між вами зачинене вікно чи прозора стіна — прямо не поцілити" : "повне укриття — прямо не поцілити";
}

const listNamed = (names: Record<string, string>, conditions: readonly string[]) => conditions.flatMap((condition) => names[condition] ?? []);
const isText = (value: string | false): value is string => value !== false;
