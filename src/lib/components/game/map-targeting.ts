"use client";

import { toast } from "sonner";
import { create } from "zustand";
import { readHeroTargetPersId, readRollTargetCreatureId } from "@/lib/stores/gameSessionStore";
import type { AimSpending, DiceRollAction, DiceRollContext } from "@/lib/stores/diceUIStore";
import { shortenSpellName } from "@/lib/logic/spell-name";
import { countCastPicks } from "@/rules/world3d/combat/cast-target";
import { parseSpellRange } from "@/rules/roll-range";
import type { Ruleset } from "@/rules/types";
import { findGameRollKind } from "@/rules/game-roll-target";
import { addTargetPick, groupTargetPicks, removeTargetPick, splitRollTargets, toggleUniqueTargetPick, type RollTargetRef, type TargetPickGroup } from "@/rules/map-target-picks";
import type { GameSessionView } from "@/server/db/game-sessions";
import { findPressedAction } from "@/lib/components/dice/roll-contexts";
import type { HeroRollKind } from "@/rules/game-roll-hero-target";
import { cancelAreaCast, findMapRoomId, showMapForPicking } from "./area-cast";
import { findActionRollKind, isAimedAtHeroes } from "./build-game-roll";
import { useGameSessionLiveStore } from "./game-session-live-store";
import { openRollOrRollQuietly } from "./quiet-attack-roll";

type TargetPicking = { sessionId: number; maxPicks: number; picks: RollTargetRef[]; spending?: AimSpending };
/// isHeal — лікування: на мапі обирають лише героїв.
/// cast — закляття без кидка: обрані цілі йдуть у подію кімнати, а не в кубики.
export type RollTargeting = TargetPicking & { roll: DiceRollContext; isHeal: boolean; cast?: { send: (targets: RollTargetRef[]) => void } };
/// «Благословення» нічого не кидає: обрані цілі отримують позначку на токені.
export type BlessTargeting = TargetPicking & { blessing: { title: string } };
export type MapTargeting = RollTargeting | BlessTargeting;

export const useMapTargetingStore = create<{ targeting: MapTargeting | null }>(() => ({ targeting: null }));

/// Атака чи шкода по одній цілі в кімнаті з мапою: ціль обирають дотиком по токену, як у BG3.
/// Одна ціль, уже закріплена, — кидок іде одразу, без зайвого кроку; промені й дротики завжди розводять на мапі.
export function startMapTargeting({ spending, ...roll }: DiceRollContext): boolean {
  const sessionId = findMapRoomId();
  const view = useGameSessionLiveStore.getState().view;
  const kind = view ? findTargetedRollKind(roll, view) : null;
  if (sessionId === null || kind === null) return false;
  const isHeal = kind === "heal";
  const maxPicks = roll.targetPicks?.count ?? 1;
  const sticky = isHeal ? null : readStickyTarget(sessionId, roll);
  if (maxPicks === 1 && sticky) return false;
  openTargeting({ sessionId, roll, isHeal, maxPicks, picks: sticky ? [sticky] : [], spending });
  return true;
}

type CastAim = { engName: string; name: string; ruleset: Ruleset; rangeText?: string | null; roller?: Pick<DiceRollContext, "fromCreatureId" | "rollerCreatureId">; spending?: AimSpending; send: (targets: RollTargetRef[]) => void };

/// Закляття без кидка на інших спершу питає «на кого»; false — питати нема про що.
export function startCastTargeting({ engName, name, ruleset, rangeText, roller, spending, send }: CastAim): boolean {
  const sessionId = findMapRoomId();
  const maxPicks = countCastPicks(ruleset, engName);
  if (sessionId === null || !maxPicks) return false;
  const range = parseSpellRange(rangeText);
  const roll: DiceRollContext = { title: shortenSpellName(name), actions: [], spell: { engName, level: 0, ruleset }, ...(range ? { range } : {}), ...roller };
  openTargeting({ sessionId, roll, isHeal: false, maxPicks, picks: [], spending, cast: { send } });
  return true;
}

/// Новий приціл закриває попередній — і вибір цілі, і зону.
function openTargeting(targeting: MapTargeting) {
  cancelMapTargeting();
  cancelAreaCast();
  useMapTargetingStore.setState({ targeting });
  showMapForPicking();
}

function findTargetedRollKind(roll: DiceRollContext, view: GameSessionView): HeroRollKind | "save" | null {
  if (roll.areaTargets || roll.rollTarget !== undefined || roll.check) return null;
  if (isAimedAtHeroes(roll) && view.myRole !== "GM") return null;
  const action = findPressedAction(roll);
  if (action?.targetSave) return "save";
  return action ? findActionRollKind(roll, action) : null;
}

function readStickyTarget(sessionId: number, roll: DiceRollContext): RollTargetRef | null {
  const id = isAimedAtHeroes(roll) ? readHeroTargetPersId(sessionId) : readRollTargetCreatureId(sessionId);
  if (id === null) return null;
  return isAimedAtHeroes(roll) ? { persId: id } : { creatureId: id };
}

export function pickMapTarget(target: RollTargetRef) {
  const { targeting } = useMapTargetingStore.getState();
  if (!targeting) return;
  const picks = "blessing" in targeting || targeting.cast ? toggleUniqueTargetPick(targeting.picks, target, targeting.maxPicks) : addTargetPick(targeting.picks, target, targeting.maxPicks);
  useMapTargetingStore.setState({ targeting: { ...targeting, picks } });
}

export function unpickMapTarget(target: RollTargetRef) {
  const { targeting } = useMapTargetingStore.getState();
  if (targeting) useMapTargetingStore.setState({ targeting: { ...targeting, picks: removeTargetPick(targeting.picks, target) } });
}

/// Закриває вибір цілі без кидка й повертає витрачене на закляття.
export function cancelMapTargeting() {
  const { targeting } = useMapTargetingStore.getState();
  useMapTargetingStore.setState({ targeting: null });
  targeting?.spending?.giveBack();
}

/// picks — замість обраних, щоб «Без цілі» кинуло кидок, нікого не зачепивши.
export function confirmMapTargets(view: GameSessionView, picks?: RollTargetRef[]) {
  const { targeting } = useMapTargetingStore.getState();
  if (!targeting || !("roll" in targeting)) return;
  useMapTargetingStore.setState({ targeting: null });
  const chosen = picks ?? targeting.picks;
  targeting.spending?.keep?.(targeting.cast && chosen);
  if (targeting.cast) return targeting.cast.send(chosen);
  const [first] = buildTargetRolls({ ...targeting, picks: chosen }, (target) => findTargetName(view, target));
  openRollOrRollQuietly(first);
}

/// Кожен промінь — свій кидок атаки й шкоди; дротики в одну ціль кидаються разом, бо влучають без атаки.
export function buildTargetRolls({ roll, maxPicks, picks }: Pick<RollTargeting, "roll" | "maxPicks" | "picks">, nameTarget: (target: RollTargetRef) => string): DiceRollContext[] {
  if (!picks.length) return [{ ...roll, rollTarget: null }];
  const isSummed = roll.targetPicks?.isSummed ?? false;
  const shots: Array<{ target: RollTargetRef; roll: DiceRollContext; note: string | null }> = isSummed
    ? groupTargetPicks(picks).map((group) => ({ target: group.target, roll: splitSummedRoll(roll, group, maxPicks), note: describeDarts(group.count) }))
    : picks.map((target, index) => ({ target, roll, note: picks.length > 1 ? `${index + 1} з ${picks.length}` : null }));
  const rolls = shots.map(({ target, roll: shot, note }) => ({ ...shot, rollTarget: target, subtitle: [shot.subtitle, note, `ціль: ${nameTarget(target)}`].filter(Boolean).join(" · ") }));
  return rolls.reduceRight<DiceRollContext[]>((chain, shot) => [chain[0] ? { ...shot, next: chain[0] } : shot, ...chain], []);
}

function splitSummedRoll(roll: DiceRollContext, group: TargetPickGroup, maxPicks: number): DiceRollContext {
  const damage = roll.actions.find((action) => findGameRollKind(action) === "damage");
  const share = (action: DiceRollAction): DiceRollAction => (action === damage ? { ...action, count: (action.count / maxPicks) * group.count, bonus: (action.bonus / maxPicks) * group.count } : action);
  return { ...roll, actions: roll.actions.map(share), ...(damage ? { autoRollKey: damage.key } : {}) };
}

function describeDarts(count: number): string {
  const lastDigit = count % 10;
  const isTeen = count % 100 >= 11 && count % 100 <= 14;
  const word = lastDigit === 1 && !isTeen ? "дротик" : lastDigit >= 2 && lastDigit <= 4 && !isTeen ? "дротики" : "дротиків";
  return `${count} ${word}`;
}

export function findTargetName(view: GameSessionView, target: RollTargetRef): string {
  if ("creatureId" in target) return view.creatures.find((creature) => creature.id === target.creatureId)?.label ?? "істота";
  const member = view.members.find((candidate) => candidate.persId === target.persId);
  return member?.persName ?? member?.name ?? "герой";
}

/// Цілей стільки, скільки дає комірка: 3 на першому колі й ще одна за кожне коло вище, як у правилах обох редакцій.
export function startBlessTargeting(title: string, slotLevel: number, spending?: AimSpending): boolean {
  const sessionId = findMapRoomId();
  if (sessionId === null) return false;
  openTargeting({ sessionId, blessing: { title }, maxPicks: 2 + Math.max(1, slotLevel), picks: [], spending });
  return true;
}

/// Вибір лишається, доки сервер не прийняв: при обриві звʼязку досить натиснути ще раз.
/// Поки сервер відповідає, закритий приціл слот не повертає: благословення могло вже спрацювати.
export async function confirmBlessing(view: GameSessionView): Promise<void> {
  const { targeting } = useMapTargetingStore.getState();
  if (!targeting || !("blessing" in targeting) || !targeting.picks.length) return;
  const { spending, ...sent } = targeting;
  useMapTargetingStore.setState({ targeting: sent });
  const result = await import("@/lib/actions/game-sessions").then(({ blessRoomTargetsAction }) => blessRoomTargetsAction(targeting.sessionId, splitRollTargets(targeting.picks))).catch(() => null);
  const current = useMapTargetingStore.getState().targeting;
  const open = current && "blessing" in current && current.blessing === targeting.blessing ? current : null;
  if (!result?.ok) {
    if (open) useMapTargetingStore.setState({ targeting: { ...open, spending } });
    else spending?.giveBack();
    return void toast.error(result?.error ?? "Не вдалося накласти благословення — перевірте звʼязок і спробуйте ще раз");
  }
  if (open) useMapTargetingStore.setState({ targeting: null });
  spending?.keep?.();
  const names = targeting.picks.map((target) => findTargetName(view, target)).join(", ");
  toast.success(`«${targeting.blessing.title}»: ${names}`, { description: "+к4 до атак і ряткидків, поки триває концентрація" });
}
