import type { Ruleset } from "@/rules/types";
import type { ZoneView } from "../zones";
import type { CloudLook, CloudStep, EffectPalette, EffectStep, EffectStepKind, StrandsStep, WashStep } from "./effect-steps";
import { findChoiceLook } from "./choice-looks";
import { findPresentation } from "./find-presentation";
import { paint } from "./presentation-parts";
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

/// Правила ховають від погляду всю зону, а показ накладання заповнює її не всю; скло стіни без обрису ледь видно, вихор не доходить до краю.
const ADDED: Readonly<Record<string, readonly EffectStep[]>> = {
  "wall-of-thorns": [grow({ form: "thorns", amount: 70, width: 0.09 })],
  "wall-of-fire": [fill("blaze", 1.2)],
  "wall-of-force": [lay("light")],
  "storm-sphere": [lay("light")],
};

type PreviousLook = ZoneDressing & { palette: EffectPalette };
/// Речі накладання тут читаються гірше за давню зону або задорогі для кадру: вона стоїть, як стояла, а накладання грає свої разово.
const AS_BEFORE: Readonly<Record<string, PreviousLook>> = {
  "acid-rain": { wash: "slick", palette: paint("#f4ffc0", "#a8d62f", "#54791a", "#2b3a0e") },
  "cloudkill": { cloud: { look: "mist", strength: 1.25 }, palette: paint("#cfd09a", "#74804a", "#38442a", "#12170d") },
  "dark-star": { wash: "light", palette: paint("#d8c8ff", "#4a3470", "#1c1030", "#030106") },
  "gate-seal": { wash: "cracks", palette: paint("#e6e0ff", "#7f9cff", "#5a3fb0", "#140f30") },
  "insect-plague": { cloud: { look: "murk", strength: 1.3 }, palette: paint("#a8925f", "#75633c", "#4b3e23", "#120d06") },
  "maddening-darkness": { cloud: { look: "murk", strength: 3.4 }, palette: paint("#3b3150", "#171024", "#0c0814", "#020103") },
  "mephitic-vapors": { cloud: { look: "mist", strength: 1.5 }, wash: "cracks", palette: paint("#b7c68c", "#6f8a55", "#3a5030", "#141f12") },
  "nerve-gas": { cloud: { look: "mist", strength: 1 }, palette: paint("#d9d4a8", "#9c9860", "#6e6a3a", "#2c2a18") },
  "reverse-gravity": { wash: "dust", palette: paint("#fdf6e4", "#d8c49a", "#8a9ab8", "#2e2a24") },
  "sleet-storm": { cloud: { look: "mist", strength: 0.9 }, palette: paint("#f6fcff", "#b4e2fa", "#5fb0e6", "#5d7c90") },
  "stinking-cloud": { cloud: { look: "mist", strength: 1.1 }, palette: paint("#f3f3a4", "#c2bb46", "#6f6a20", "#2c2a0e") },
  "wall-of-sand": { cloud: { look: "mist", strength: 1.5 }, palette: paint("#f1dcae", "#c39b5c", "#7d5d31", "#33240f") },
  "wrath-of-nature": { wash: "roots", strands: { form: "vines", amount: 60, width: 0.14 }, palette: paint("#e6f0b0", "#6f9a3a", "#6e4a28", "#1c1a0c") },
};

/// На слабкому пристрої в кадр вміщається лише давня зона.
const AS_BEFORE_ON_LIGHT: Readonly<Record<string, PreviousLook>> = {
  "blade-barrier": { wash: "light", palette: paint("#f4f7fa", "#7d8899", "#c23a3a", "#20242a") },
  "control-winds": { wash: "light", palette: paint("#fffaf0", "#d9cfb2", "#a89a78", "#3a3428") },
  "evards-black-tentacles": { wash: "slick", strands: { form: "vines", amount: 90, width: 0.12 }, palette: paint("#5a4d70", "#2c2239", "#160f20", "#07040b") },
  "prismatic-wall": { wash: "light", palette: paint("#ffe94a", "#ff4a5a", "#3f7cff", "#2fd46a") },
  "whirlwind": { wash: "light", palette: paint("#fbfdff", "#c8ccc4", "#988a68", "#3c362a") },
};

/// Під густою хмарою цього шару не видно, або зона з ним не вміщається в бюджет кадру. Слід названо видом сліду, річ — формою.
const LEFT_TO_CAST: Readonly<Record<string, string>> = {
  "delerium-meteor-swarm": "scorch", "incendiary-cloud": "scorch", "weave-the-elder-sign": "scorch",
  "hunger-of-hadar": "frost", "wall-of-fire": "tongues",
  "blade-barrier": "dagger", "control-winds": "blown", "dawn": "pool", "evards-black-tentacles": "slick cloud",
};
/// На слабкому пристрої цей шар не вміщається в бюджет, а давня зона ще дорожча.
const LEFT_TO_CAST_ON_LIGHT: Readonly<Record<string, string>> = { "conjure-the-deep-haze": "cracks" };

/// Незнайома зона теж має видиму межу: гравець мусить знати, куди не ставати.
export function findZoneLook(ruleset: Ruleset, spell: string, choice?: string | null, isLight = false): ZoneLook {
  const { palette, lightShare, steps } = findPresentation({ ruleset, spell, choice, damageType: null, isHealing: false, hasVolume: true, hasFlight: false });
  const before = findPrevious(spell, isLight);
  const dressing = before ?? findDressing(ruleset, spell, choice);
  const kept = before ? [] : steps.filter((step) => isKept(spell, step, dressing, isLight));
  const added = [...(before ? [] : ADDED[spell] ?? []), ...dressZone(dressing)];
  return { palette: before?.palette ?? palette, lightShare, steps: kept, added: markBorder(spell, kept, added), isReduced: false };
}

/// Кроки накладання, які надалі тримає сама зона.
export function isZoneStep({ ruleset, spell, choice }: { ruleset: Ruleset; spell: string | null; choice?: string | null }, step: EffectStep, isLight = false): boolean {
  return spell !== null && !findPrevious(spell, isLight) && isKept(spell, step, findDressing(ruleset, spell, choice), isLight);
}

const findPrevious = (spell: string, isLight: boolean): PreviousLook | undefined => AS_BEFORE[spell] ?? (isLight ? AS_BEFORE_ON_LIGHT[spell] : undefined);
const findDressing = (ruleset: Ruleset, spell: string, choice?: string | null): ZoneDressing => findChoiceLook(ruleset, spell, choice)?.zone ?? {};

function isKept(spell: string, step: EffectStep, dressing: ZoneDressing, isLight: boolean): boolean {
  if (!LASTING.includes(step.kind) || step.kind in dressing || !("lasts" in step)) return false;
  const names: unknown[] = [step.kind === "wash" ? step.look : step.kind, "form" in step ? step.form : null];
  const left = LEFT_TO_CAST[spell] ?? (isLight ? LEFT_TO_CAST_ON_LIGHT[spell] : undefined);
  if (left?.split(" ").some((name) => names.includes(name))) return false;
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
export function chooseShownZones<Zone extends Pick<StandingZone, "ruleset" | "spell" | "choice">>(zones: readonly Zone[], { zones: limit, clouds, isLight = false }: { zones: number; clouds: number; isLight?: boolean }): (Zone & { look: ZoneLook })[] {
  const looked = zones.map((zone) => ({ ...zone, look: findZoneLook(zone.ruleset, zone.spell, zone.choice, isLight) }));
  return looked.sort((left, right) => rankCloud(right) - rankCloud(left)).slice(0, limit)
    .map((zone, index) => (index >= clouds && hasCloud(zone) ? { ...zone, look: dropClouds(zone.spell, zone.look) } : zone));
}

function dropClouds(spell: string, look: ZoneLook): ZoneLook {
  const [steps, added] = [look.steps, look.added].map((list) => list.filter(({ kind }) => kind !== "cloud"));
  return { ...look, steps, added: markBorder(spell, steps, added), isReduced: true };
}
