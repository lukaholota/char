import type { Ruleset } from "@/rules/types";
import type { ZoneView } from "../zones";
import type { CloudLook, CloudStep, EffectPalette, EffectStep, StrandsStep, WashStep } from "./effect-steps";
import { findChoiceLook } from "./choice-looks";
import { findSpellPresentation } from "./spell-presentations";
import { findZoneRule } from "./zone-rules";

/// Зона, що стоїть на місці, доки її не приберуть: `volume` уже там, де її показують.
export type StandingZone = Pick<ZoneView, "id" | "spell" | "choice" | "ruleset" | "volume" | "ageMs">;
/// Куди й як швидко тече вміст зони, метрів за секунду в шумі.
export type ZoneDrift = { ahead: number; up: number };
export type ZoneLook = {
  palette: EffectPalette;
  cloud: { look: CloudLook; strength: number; drift?: ZoneDrift } | null;
  wash: WashStep["look"] | null;
  strands: Pick<StrandsStep, "form" | "amount" | "width"> | null;
};

/// Коротше — спалах самого накладання, а не те, що лишається.
const LASTING_MS = 4000;
const BLANK = { cloud: null, wash: null, strands: null };
const paint = (core: string, body: string, edge: string, dark: string): EffectPalette => ({ core, body, edge, dark });
const FLAME = paint("#fff0c2", "#ff7a1c", "#c22a06", "#4d4139");
const FROST = paint("#f6fcff", "#b4e2fa", "#5fb0e6", "#5d7c90");
const MURK = paint("#3b3150", "#171024", "#0c0814", "#020103");
const ARCANE = paint("#f4f6ff", "#8fb4ff", "#4a5fe0", "#141a38");
const RADIANT = paint("#fffdf0", "#ffe08a", "#e0a63a", "#6a542a");
const THORNS = paint("#7d6a48", "#5a4c2c", "#241f12", "#12130a");

const fill = (palette: EffectPalette, look: CloudLook, strength: number, wash: ZoneLook["wash"] = null): ZoneLook => ({ ...BLANK, palette, cloud: { look, strength }, wash });
const flow = (look: ZoneLook, ahead: number, up: number): ZoneLook => ({ ...look, cloud: look.cloud && { ...look.cloud, drift: { ahead, up } } });
const mark = (palette: EffectPalette): ZoneLook => ({ ...BLANK, palette, wash: "light" });

/// Зони, що стоять інакше, ніж накладалися, або не мають показу накладання: спільна механіка, різниця лише в барві й густині.
const ZONES: Readonly<Record<string, ZoneLook>> = {
  "stinking-cloud": fill(paint("#f3f3a4", "#c2bb46", "#6f6a20", "#2c2a0e"), "mist", 1.1),
  "insect-plague": fill(paint("#a8925f", "#75633c", "#4b3e23", "#120d06"), "murk", 1.3),
  "sleet-storm": fill(FROST, "mist", 0.9, "frost"),
  "hunger-of-hadar": fill(MURK, "murk", 3.4),
  "maddening-darkness": fill(MURK, "murk", 3.4),
  "storm-sphere": fill(paint("#eef4ff", "#a9bcd8", "#5c6f94", "#28324a"), "mist", 0.7, "light"),
  "sickening-radiance": fill(paint("#f1ffc4", "#b7e04a", "#5f8a1c", "#26330c"), "mist", 0.5, "light"),
  "dawn": fill(RADIANT, "pillar", 0.8, "light"),
  "incendiary-cloud": fill(FLAME, "blaze", 0.8, "scorch"),
  "create-bonfire": fill(FLAME, "blaze", 1, "scorch"),
  "flaming-sphere": fill(FLAME, "blaze", 1.2, "scorch"),
  "wall-of-fire": fill(FLAME, "blaze", 1.2, "scorch"),
  "wall-of-ice": fill(FROST, "frost", 2.8, "frost"),
  "wall-of-water": fill(paint("#e9f8ff", "#6fb6d8", "#2b6f9a", "#12303f"), "mist", 1.2),
  "wall-of-sand": fill(paint("#f1dcae", "#c39b5c", "#7d5d31", "#33240f"), "mist", 1.5),
  "wind-wall": fill(paint("#f4fbff", "#b7cbd4", "#6d8894", "#2a363c"), "mist", 0.5),
  "wall-of-light": fill(RADIANT, "mist", 0.8, "light"),
  "wall-of-thorns": { ...BLANK, palette: THORNS, strands: { form: "thorns", amount: 230, width: 0.055 }, wash: "roots" },
  "evards-black-tentacles": { ...BLANK, palette: paint("#5a4d70", "#2c2239", "#160f20", "#07040b"), strands: { form: "vines", amount: 90, width: 0.12 }, wash: "slick" },
  "zone-of-truth": mark(RADIANT),
  "gust-of-wind": flow(fill(paint("#e9e2cf", "#b8ad95", "#8f7d4c", "#5b4024"), "mist", 0.7, "blown"), 2.6, 0),
  "dust-devil": flow(fill(paint("#f0dfba", "#b99a66", "#7a6040", "#2e2417"), "mist", 1.2, "ring"), 0, 1.6),
  "silence": fill(paint("#ffffff", "#d3dcf0", "#7d86a0", "#20242f"), "mist", 0.06, "light"),
};

/// Зона, що стоїть, ще не вміє важких тіл: доки так, тримає їхню найближчу хмару.
const STANDS_AS: { [Look in CloudStep["look"]]?: CloudLook } = { funnel: "mist", gas: "mist", shaft: "pillar" };
const settleCloud = ({ look, strength }: CloudStep): NonNullable<ZoneLook["cloud"]> => ({ look: STANDS_AS[look] ?? (look as CloudLook), strength });

/// Незнайома зона теж має видиму межу: гравець мусить знати, куди не ставати.
export function findZoneLook(ruleset: Ruleset, spell: string, choice?: string | null): ZoneLook {
  const look = findPlainZoneLook(ruleset, spell);
  const chosen = findChoiceLook(ruleset, spell, choice);
  return chosen ? { ...look, palette: chosen.palette ?? look.palette, ...chosen.zone } : look;
}

function findPlainZoneLook(ruleset: Ruleset, spell: string): ZoneLook {
  if (ZONES[spell]) return ZONES[spell];
  const shown = findSpellPresentation(ruleset, spell);
  const lasting = shown?.steps.filter(isZoneStep) ?? [];
  if (!shown || !lasting.length) return mark(shown?.palette ?? ARCANE);
  return lasting.reduce<ZoneLook>((look, step) => ({ ...look, [step.kind]: step.kind === "wash" ? step.look : step.kind === "cloud" ? settleCloud(step) : step }), { ...BLANK, palette: shown.palette });
}

type ZoneStep = Extract<EffectStep, { kind: "cloud" | "wash" | "strands" }>;
/// Кроки накладання, які надалі показує сама зона; кіптява — слід минулого вогню, а не зона.
export function isZoneStep(step: EffectStep): step is ZoneStep {
  if (step.kind === "strands") return true;
  if (step.kind === "wash" && step.look === "scorch") return false;
  return (step.kind === "cloud" || step.kind === "wash") && step.place === "center" && step.meters === null && step.lasts >= LASTING_MS;
}

/// Чи спиняє зона погляд за правилами: решта мусить показувати, хто в ній стоїть.
export const isZoneOpaque = ({ ruleset, spell }: Pick<StandingZone, "ruleset" | "spell">): boolean => findZoneRule(ruleset, spell)?.blocks.includes("sight") === true;

const rankCloud = (zone: Pick<StandingZone, "ruleset" | "spell"> & { look: ZoneLook }): number => (zone.look.cloud ? (isZoneOpaque(zone) ? 2 : 1) : 0);

/// Хмар пристрій тягне менше, ніж зон: зайва показує саму межу. Першими йдуть ті, що спиняють погляд, далі решта хмар.
export function chooseShownZones<Zone extends Pick<StandingZone, "ruleset" | "spell" | "choice">>(zones: readonly Zone[], { zones: limit, clouds }: { zones: number; clouds: number }): (Zone & { look: ZoneLook })[] {
  const looked = zones.map((zone) => ({ ...zone, look: findZoneLook(zone.ruleset, zone.spell, zone.choice) }));
  return looked.sort((left, right) => rankCloud(right) - rankCloud(left)).slice(0, limit)
    .map((zone, index) => (zone.look.cloud && index >= clouds ? { ...zone, look: { ...zone.look, cloud: null, wash: zone.look.wash ?? "light" } } : zone));
}
