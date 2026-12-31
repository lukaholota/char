import type { Ruleset } from "@/rules/types";
import type { ZoneView } from "../zones";
import type { CloudLook, CloudStep, EffectPalette, EffectStep, EffectStepKind, StrandsStep, WashStep } from "./effect-steps";
import { findChoiceLook } from "./choice-looks";
import { findPresentation } from "./find-presentation";
import { WALL_SPELLS } from "./wall-forms";
import { findZoneRule } from "./zone-rules";

/// Зона, що стоїть на місці, доки її не приберуть: `volume` уже там, де її показують.
export type StandingZone = Pick<ZoneView, "id" | "spell" | "choice" | "ruleset" | "volume" | "ageMs">;
/// Чим вибір накладання міняє саму зону.
export type ZoneDressing = { cloud?: { look: CloudLook; strength: number } | null; wash?: WashStep["look"] | null; strands?: Pick<StrandsStep, "form" | "amount" | "width"> | null };
/// Зона стоїть тим самим, що лишило накладання: steps — його власні кроки, added — чого в показі не було.
export type ZoneLook = { palette: EffectPalette; lightShare: number; steps: readonly EffectStep[]; added: readonly EffectStep[]; isReduced: boolean };

const LASTING: readonly EffectStepKind[] = [
  "cloud", "wash", "strands", "liquid", "surface", "structure", "crystals", "growth", "tongues", "swarm", "ribbon", "prop", "body", "vortex", "facet", "weave", "circles", "sign", "rift", "crack", "thread",
];
/// Кільце розбігається й зникає, краплі падають: стояти їм нічим.
const PASSING_FORMS: readonly string[] = ["crown", "jets", "stream"];
/// Лишається те, що почалося невдовзі після удару й тримається довше за сам спалах.
const [LATEST_START_MS, SHORTEST_MS, EARLIEST_END_MS] = [2000, 1700, 2600];

const lay = (look: WashStep["look"]): WashStep => ({ kind: "wash", from: "impact", at: 0, lasts: 5000, place: "center", look, meters: null });
const fill = (look: CloudLook, strength: number): CloudStep => ({ kind: "cloud", from: "impact", at: 0, lasts: 5000, place: "center", look, meters: null, opensMs: 900, swirl: 0, strength });
const grow = (strands: Pick<StrandsStep, "form" | "amount" | "width">): StrandsStep => ({ kind: "strands", from: "impact", at: 0, lasts: 5000, place: "center", ...strands });

/// Правила ховають від погляду всю зону, а показ накладання заповнює її не всю.
const ADDED: Readonly<Record<string, readonly EffectStep[]>> = {
  "sleet-storm": [fill("mist", 0.9)],
  "maddening-darkness": [fill("murk", 3.4)],
  "wall-of-thorns": [grow({ form: "thorns", amount: 70, width: 0.09 })],
};

/// Незнайома зона теж має видиму межу: гравець мусить знати, куди не ставати.
export function findZoneLook(ruleset: Ruleset, spell: string, choice?: string | null): ZoneLook {
  const { palette, lightShare, steps } = findPresentation({ ruleset, spell, choice, damageType: null, isHealing: false, hasVolume: true, hasFlight: false });
  const dressing = findChoiceLook(ruleset, spell, choice)?.zone ?? {};
  const kept = steps.filter((step) => isKept(step, dressing));
  const added = [...(ADDED[spell] ?? []), ...dressZone(dressing)];
  return { palette, lightShare, steps: kept, added: markBorder(spell, kept, added), isReduced: false };
}

/// Кроки накладання, які надалі тримає сама зона.
export function isZoneStep({ ruleset, spell, choice }: { ruleset: Ruleset; spell: string | null; choice?: string | null }, step: EffectStep): boolean {
  return spell !== null && isKept(step, findChoiceLook(ruleset, spell, choice)?.zone ?? {});
}

function isKept(step: EffectStep, dressing: ZoneDressing): boolean {
  if (!LASTING.includes(step.kind) || step.kind in dressing || !("lasts" in step)) return false;
  if ("place" in step && step.place !== "center" && step.place !== "source") return false;
  if (step.kind === "wash" && step.look === "ring") return false;
  if ("form" in step && PASSING_FORMS.includes(step.form ?? "")) return false;
  return step.at < LATEST_START_MS && step.lasts >= SHORTEST_MS && step.at + step.lasts >= EARLIEST_END_MS;
}

const dressZone = ({ cloud, wash, strands }: ZoneDressing): EffectStep[] => [...(cloud ? [fill(cloud.look, cloud.strength)] : []), ...(wash ? [lay(wash)] : []), ...(strands ? [grow(strands)] : [])];

/// Речі самі показують, куди сягає зона, лише коли заповнюють її всю; у стіні кожна хмара й пляма лягає на всю її довжину.
const FILLING: readonly EffectStepKind[] = ["strands", "structure", "tongues", "facet", "liquid", "surface"];
const isFilling = (spell: string, step: EffectStep) => FILLING.includes(step.kind) || ((step.kind === "cloud" || step.kind === "wash") && (step.meters === null || WALL_SPELLS.includes(spell)));
const markBorder = (spell: string, steps: readonly EffectStep[], added: readonly EffectStep[]) => ([...steps, ...added].some((step) => isFilling(spell, step)) ? added : [...added, lay("light")]);

/// Чи спиняє зона погляд за правилами: решта мусить показувати, хто в ній стоїть.
export const isZoneOpaque = ({ ruleset, spell }: Pick<StandingZone, "ruleset" | "spell">): boolean => findZoneRule(ruleset, spell)?.blocks.includes("sight") === true;

const hasCloud = ({ look }: { look: ZoneLook }) => [...look.steps, ...look.added].some(({ kind }) => kind === "cloud");
const rankCloud = (zone: Pick<StandingZone, "ruleset" | "spell"> & { look: ZoneLook }): number => (hasCloud(zone) ? (isZoneOpaque(zone) ? 2 : 1) : 0);

/// Хмар пристрій тягне менше, ніж зон: зайва показує саму межу. Першими йдуть ті, що спиняють погляд, далі решта хмар.
export function chooseShownZones<Zone extends Pick<StandingZone, "ruleset" | "spell" | "choice">>(zones: readonly Zone[], { zones: limit, clouds }: { zones: number; clouds: number }): (Zone & { look: ZoneLook })[] {
  const looked = zones.map((zone) => ({ ...zone, look: findZoneLook(zone.ruleset, zone.spell, zone.choice) }));
  return looked.sort((left, right) => rankCloud(right) - rankCloud(left)).slice(0, limit)
    .map((zone, index) => (index >= clouds && hasCloud(zone) ? { ...zone, look: dropClouds(zone.spell, zone.look) } : zone));
}

function dropClouds(spell: string, look: ZoneLook): ZoneLook {
  const [steps, added] = [look.steps, look.added].map((list) => list.filter(({ kind }) => kind !== "cloud"));
  return { ...look, steps, added: markBorder(spell, steps, added), isReduced: true };
}
