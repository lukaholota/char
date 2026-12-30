"use client";

import { cn } from "@/lib/utils";
import { CREATURE_TOKEN_SIZE_LABELS, type CreatureTokenSize } from "@/rules/game-map-creatures";
import { DYES, type DyeName } from "@/rules/world3d/creatures/creature-dyes";
import { BODIES, checkRecipe, CREATURE_PARTS, findDonors, type BodyName, type CreaturePart, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { buildStartingLook, canTakeParts, changeBody, changePart, DYE_TITLES, listPartHosts, PART_NAMES } from "@/rules/world3d/workshop/creature-look";
import { ACTIVE } from "../../editor/panels/fields";
import { FieldGroup, LookSlider, OptionGrid } from "../look-fields";
import type { ActName } from "../look-viewer";
import type { CreatureMeasure } from "./creature-studio";

type PanelProps = { look: CreatureRecipe; change: (look: CreatureRecipe, tag?: string) => void };
const HUMAN_METERS = 1.8;
const ACT_TITLES: Partial<Record<ActName, string>> = { chop: "Головна атака", slash: "Друга атака", hurt: "Отримує удар", cheer: "Погрожує", dodge: "Ухиляється" };
const OWN_PART: Record<CreaturePart, string> = { head: "Своя", tail: "Свій", wings: "Свої" };
const nameBody = (body: BodyName) => BODIES[body].title.replace(/^./u, (letter) => letter.toUpperCase());
const listBodyOptions = (bodies: readonly BodyName[]) => bodies.map((body) => ({ value: body, label: nameBody(body) }));
const formatLength = (meters: number) => (meters < 1 ? `${Math.max(1, Math.round(meters * 100))} см` : `${meters.toFixed(1).replace(".", ",")} м`);

type BodyProps = Omit<PanelProps, "look"> & { look: CreatureRecipe | null; onLost: (parts: CreaturePart[]) => void };

export function BodyPanel({ look, change, onLost }: BodyProps) {
  const pick = (body: BodyName) => {
    if (!look) return change(buildStartingLook(body));
    if (body === look.body) return;
    const { recipe, lost } = changeBody(look, body);
    change(recipe);
    onLost(lost);
  };
  return (
    <FieldGroup title="Скелет і хода" note={`Тіло визначає, скільки в істоти ніг і як вона рухається. ${look ? "Забарвлення, розмір і сумісні частини лишаються з вами." : "Виберіть тіло — тоді відкриються частини, колір, розмір і рух."}`}>
      <OptionGrid<BodyName | null> label="Тіло" value={look?.body ?? null} options={listBodyOptions(Object.keys(BODIES) as BodyName[])} onChange={(body) => body && pick(body)} />
    </FieldGroup>
  );
}

export function PartsPanel({ look, change }: PanelProps) {
  if (!canTakeParts(look.body)) return <FixedBody look={look} change={change} />;
  return (
    <>
      {CREATURE_PARTS.map((part) => (
        <FieldGroup key={part} title={PART_NAMES[part]}>
          <OptionGrid<BodyName | null> label={PART_NAMES[part]} value={look[part] ?? null} options={[{ value: null, label: nameOwnPart(look.body, part) }, ...listBodyOptions(findDonors(look.body, part))]} onChange={(donor) => change(changePart(look, part, donor))} />
        </FieldGroup>
      ))}
      <p className="text-sm text-slate-400">Павук, змія, слиз і огр мають інші скелети, тож їхні частини сюди не сядуть.</p>
    </>
  );
}

const nameOwnPart = (body: BodyName, part: CreaturePart) => ((BODIES[body].gives as readonly CreaturePart[]).includes(part) ? `${OWN_PART[part]} (${BODIES[body].title})` : "Немає");

function FixedBody({ look, change }: PanelProps) {
  const [host] = listPartHosts();
  const check = checkRecipe({ ...look, head: host });
  return (
    <FieldGroup title="Чужі частини сюди не стають" note="Або лишіть готову модель і змініть її забарвлення й розмір.">
      <p className="text-sm text-slate-200">{check.isReady ? null : check.reason} Щоб скласти істоту з частин, візьміть інше тіло:</p>
      <OptionGrid<BodyName | null> label="Тіла, що приймають частини" value={null} options={listBodyOptions(listPartHosts())} onChange={(body) => body && change(changeBody(look, body).recipe)} />
    </FieldGroup>
  );
}

export function DyePanel({ look, change }: PanelProps) {
  return (
    <div role="radiogroup" aria-label="Забарвлення" className="grid grid-cols-2 gap-1.5">
      {(Object.keys(DYES) as DyeName[]).map((dye) => (
        <button key={dye} type="button" role="radio" aria-checked={dye === look.dyes} onClick={() => change({ ...look, dyes: dye })} className={cn("flex min-h-11 items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/10", dye === look.dyes && ACTIVE)}>
          <span aria-hidden className="flex h-6 w-9 shrink-0 overflow-hidden rounded-md ring-1 ring-inset ring-white/20">
            {[DYES[dye].main, DYES[dye].pale, DYES[dye].warm].map((color) => <span key={color} className="flex-1" style={{ backgroundColor: color }} />)}
          </span>
          {DYE_TITLES[dye]}
        </button>
      ))}
    </div>
  );
}

type SizeProps = PanelProps & { measure: CreatureMeasure | null; tokenSize: CreatureTokenSize; settle: () => void };

export function SizePanel({ look, change, settle, measure, tokenSize }: SizeProps) {
  const [height, length] = measure ? [measure.height * look.scale, measure.length * look.scale] : [0, 0];
  const size = `${formatLength(height)} заввишки, ${formatLength(length)} завдовжки`;
  return (
    <>
      <LookSlider label="Розмір моделі" value={look.scale} min={0.1} max={3} step={0.01} ends={["Крихітна", "Величезна"]} onChange={(scale) => change({ ...look, scale }, "scale")} onSettle={settle} />
      {measure ? <HumanScale height={height} length={length} text={size} /> : null}
      <p className="text-sm text-slate-400">Правил це не змінює: у бою істота й далі займає місце як «{CREATURE_TOKEN_SIZE_LABELS[tokenSize]}».</p>
    </>
  );
}

/// На превʼю всі істоти однакові завбільшки, тож справжній розмір видно поруч із людиною.
function HumanScale({ height, length, text }: CreatureMeasure & { text: string }) {
  const tallest = Math.max(HUMAN_METERS, height, length * 0.4);
  const share = (meters: number) => `${(meters / tallest) * 100}%`;
  return (
    <figure className="space-y-2">
      <div aria-hidden className="flex h-28 items-end gap-3 border-b border-white/20 px-2">
        <span className="w-[6%] rounded-t-full bg-slate-400" style={{ height: share(HUMAN_METERS) }} />
        <span className="rounded-t-lg bg-arcane-300/70" style={{ height: share(height), width: `${Math.min(88, (length / tallest) * 35)}%` }} />
      </div>
      <figcaption className="text-sm text-slate-200">{text}. Поруч — людина {formatLength(HUMAN_METERS)}.</figcaption>
    </figure>
  );
}

export const MotionPanel = ({ play }: { play: (act: ActName) => void }) => (
  <FieldGroup title="Подивитися в русі" note="Рухи належать тілу: інше тіло — інша атака. Їх не треба налаштовувати.">
    <div className="grid grid-cols-2 gap-1.5">
      {Object.entries(ACT_TITLES).map(([act, title]) => <button key={act} type="button" onClick={() => play(act as ActName)} className="min-h-11 rounded-xl px-3 text-left text-sm text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/10">{title}</button>)}
    </div>
  </FieldGroup>
);
