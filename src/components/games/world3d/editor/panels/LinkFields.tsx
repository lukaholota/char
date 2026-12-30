"use client";

import { Crosshair, Square, Volume2, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { startAmbientLayer, type AmbientLayer } from "@/lib/components/game/scene-sounds";
import { damageTypeTranslations } from "@/lib/refs/damage-type-labels";
import { ABILITY_KEYS } from "@/rules/feat-grants";
import { TOKEN_CONDITION_LABELS } from "@/rules/token-conditions";
import { DAMAGE_TYPE_KEYS, type AbilityKey, type DamageTypeKey } from "@/rules/types";
import { PLANTS } from "@/rules/world3d/edit/scatter";
import { listIncomingPortals } from "@/rules/world3d/mechanisms";
import { TRAP_DIE_SIDES, ZONE_SOUND_REACH_MM, ZONE_USES, type PropNode, type WorldNode, type ZoneNode, type ZoneSound, type ZoneTrap } from "@/rules/world3d/nodes";
import { toMm } from "@/rules/world3d/units";
import { changeNodes } from "../editor-actions";
import { findGain } from "../../sound/sound-levels";
import { AmbientSoundChips } from "../../../AmbientSoundChips";
import { nameNode, ZONE_NAMES, ZONE_NOTES } from "../editor-names";
import { patchNode, type Patch } from "../look";
import { changeTrap, changeUse, findPulled, listExitScenes } from "../node-links";
import { FeetField, IconButton, listOptions, NumberField, PanelButton, PickField, RangeField, SwitchField } from "./fields";
import { useEditor, useEditorState } from "./use-editor";

/// Бібліотека з серверними діями приходить лише до зони звуку.
const ZoneOwnSounds = dynamic(() => import("./ZoneOwnSounds"), { ssr: false, loading: () => <p className="text-sm text-slate-400">Відкриваємо ваші звуки…</p> });
const NONE = "none";
const ABILITY_NAMES: Record<AbilityKey, string> = { STR: "Сила", DEX: "Спритність", CON: "Статура", INT: "Інтелект", WIS: "Мудрість", CHA: "Харизма" };
const DAMAGE_NAMES = Object.fromEntries(DAMAGE_TYPE_KEYS.map((key) => [key, damageTypeTranslations[key]])) as Record<DamageTypeKey, string>;
const FIRST_DAMAGE = { count: 1, sides: 10, type: "PIERCING" } as const;
const FIRST_SOUND = { volume: 70, reachMm: toMm(20) };
/// Проба звучить як посеред зони за звичайних рівнів гравця.
const PREVIEW_GAIN = 0.55;

export function ZoneFields({ node }: { node: ZoneNode }) {
  const editor = useEditor();
  const patch = (next: Patch<ZoneNode>) => void changeNodes(editor, "Зона", [node], () => patchNode(node, next));
  return (
    <>
      <PickField label="Зона" value={node.use} options={listOptions(ZONE_NAMES, [...ZONE_USES])} onChange={(use) => patch({ ...changeUse(node, use), sound: use === "sound" ? node.sound : undefined })} />
      <p className="text-sm text-slate-400">{ZONE_NOTES[node.use]}</p>
      {node.use === "portal" || node.use === "descent" ? <TargetZone node={node} onChange={(target) => patch({ target })} /> : null}
      {node.use === "exit" ? <ScenePick value={node.target && "scene" in node.target ? node.target.scene : null} onChange={(scene) => patch({ target: scene === null ? undefined : { scene } })} /> : null}
      {node.use === "trap" ? <TrapFields trap={node.trap ?? {}} onChange={(trap) => patch({ trap })} /> : null}
      {node.use === "sound" ? <SoundFields key={node.id} sound={node.sound} onChange={(sound) => patch({ sound })} /> : null}
    </>
  );
}

function TargetZone({ node, onChange }: { node: ZoneNode; onChange: (target: ZoneNode["target"]) => void }) {
  const nodes = useEditorState((state) => state.document.nodes);
  const zones = nodes.filter((other): other is ZoneNode => other.kind === "zone");
  const [back] = node.use === "portal" && !node.target ? listIncomingPortals(node, zones) : [];
  const chosen = node.target && "zone" in node.target ? node.target.zone : NONE;
  const options = [{ value: NONE, label: back ? `Назад у «${nameNode(back)}»` : "Не вказано" }, ...nameApart(zones.filter(({ id }) => id !== node.id))];
  if (!options.some(({ value }) => value === chosen)) options.push({ value: chosen, label: "Зони більше немає" });
  return (
    <>
      <PickField label="Куди веде" value={chosen} options={options} onChange={(zone) => onChange(zone === NONE ? undefined : { zone })} />
      <LinkButton node={node}>Вказати зону на місці</LinkButton>
    </>
  );
}

/// Дві зони з однією назвою в переліку мають різнитися.
function nameApart(zones: readonly ZoneNode[]) {
  const seen = new Map<string, number>();
  return zones.map((zone) => {
    const name = nameNode(zone);
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return { value: zone.id, label: count > 1 ? `${name} (${count})` : name };
  });
}

export function ScenePick({ value, onChange }: { value: number | null; onChange: (scene: number | null) => void }) {
  const editor = useEditor();
  const scenes = listExitScenes(editor);
  const options = [{ value: NONE, label: "Не вказано" }, ...scenes.map(({ id, name }) => ({ value: String(id), label: name }))];
  if (value !== null && !scenes.some(({ id }) => id === value)) options.push({ value: String(value), label: "Сцени більше немає" });
  return (
    <>
      <PickField label="У яку сцену" value={value === null ? NONE : String(value)} options={options} onChange={(scene) => onChange(scene === NONE ? null : Number(scene))} />
      {scenes.length ? null : <p className="text-sm text-slate-400">У кампанії ще немає іншої сцени з мапою чи світом.</p>}
    </>
  );
}

function TrapFields({ trap, onChange }: { trap: ZoneTrap; onChange: (trap: ZoneTrap) => void }) {
  const patch = (next: { [Field in keyof ZoneTrap]?: ZoneTrap[Field] | undefined }) => onChange(changeTrap(trap, next));
  const { save, damage } = trap;
  return (
    <>
      <PickField label="Ряткидок" value={save ?? NONE} options={[{ value: NONE, label: "Без ряткидка" }, ...listOptions(ABILITY_NAMES, [...ABILITY_KEYS])]} onChange={(next) => patch({ save: next === NONE ? undefined : next })} />
      {save ? <NumberField label="Складність" min={1} max={40} value={trap.dc ?? null} onCommit={(dc) => patch({ dc: Math.round(dc) })} /> : null}
      <SwitchField label="Завдає шкоди" isChecked={!!damage} onChange={(isHurting) => patch({ damage: isHurting ? FIRST_DAMAGE : undefined })} />
      {damage ? <DamageFields damage={damage} onChange={(next) => patch({ damage: next })} /> : null}
      {save && damage ? <SwitchField label="Вдалий ряткидок — половина шкоди" isChecked={!!trap.isHalfOnSave} onChange={(isHalf) => patch({ isHalfOnSave: isHalf || undefined })} /> : null}
      <PickField label="Стан" value={trap.condition ?? NONE} options={[{ value: NONE, label: "Не накладає" }, ...listOptions(TOKEN_CONDITION_LABELS)]} onChange={(condition) => patch({ condition: condition === NONE ? undefined : condition })} />
    </>
  );
}

type Damage = NonNullable<ZoneTrap["damage"]>;

function DamageFields({ damage, onChange }: { damage: Damage; onChange: (damage: Damage) => void }) {
  const { type, bonus, ...dice } = damage;
  const change = (next: { count?: number; sides?: Damage["sides"]; bonus?: number; type?: DamageTypeKey }) => {
    const [flat, kind] = [next.bonus ?? bonus, next.type ?? type];
    onChange({ count: Math.round(next.count ?? dice.count), sides: next.sides ?? dice.sides, ...(flat && { bonus: Math.round(flat) }), ...(kind && { type: kind }) });
  };
  return (
    <>
      <div className="grid grid-cols-3 items-end gap-2">
        <NumberField isCompact label="Кубиків" min={1} max={40} value={dice.count} onCommit={(count) => change({ count })} />
        <PickField isCompact label="Кубик" value={String(dice.sides)} options={TRAP_DIE_SIDES.map((sides) => ({ value: String(sides), label: `к${sides}` }))} onChange={(sides) => change({ sides: TRAP_DIE_SIDES.find((known) => String(known) === sides) })} />
        <NumberField isCompact label="Додати" min={0} max={200} value={bonus ?? 0} onCommit={(flat) => change({ bonus: flat })} />
      </div>
      <PickField label="Вид шкоди" value={type ?? NONE} options={[...(type ? [] : [{ value: NONE, label: "Не вказано" } as const]), ...listOptions(DAMAGE_NAMES)]} onChange={(kind) => change({ type: kind === NONE ? undefined : kind })} />
    </>
  );
}

/// Та сама бібліотека, що й у «Звуках» столу: вбудовані фони й свої записи майстра.
function SoundFields({ sound, onChange }: { sound?: ZoneSound; onChange: (sound: ZoneSound | undefined) => void }) {
  const choose = (key: ZoneSound["key"]) => onChange({ ...FIRST_SOUND, ...sound, key });
  const toggle = (key: ZoneSound["key"]) => (sound?.key === key ? onChange(undefined) : choose(key));
  return (
    <>
      <div role="group" aria-label="Що звучить" className="space-y-1.5">
        <p className="text-sm text-slate-300">Що звучить</p>
        <AmbientSoundChips isChosen={(key) => sound?.key === key} onToggle={toggle} />
      </div>
      <ZoneOwnSounds chosen={sound?.key} onChoose={choose} onToggle={toggle} />
      {sound ? (
        <>
          <RangeField label="Гучність" format={(volume) => `${volume}%`} min={0} max={100} step={5} value={sound.volume} onChange={(volume) => onChange({ ...sound, volume })} />
          <FeetField label="Чути за краєм" min={0} max={ZONE_SOUND_REACH_MM} value={sound.reachMm} onCommit={(reachMm) => onChange({ ...sound, reachMm })} />
          <SoundPreview key={sound.key} sound={sound} />
        </>
      ) : <p className="text-sm text-slate-400">Без звуку зона мовчить.</p>}
    </>
  );
}

function SoundPreview({ sound: { key, volume } }: { sound: ZoneSound }) {
  const layer = useRef<AmbientLayer | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const stop = () => {
    layer.current?.stop();
    layer.current = null;
    setIsPlaying(false);
  };
  const play = () => {
    layer.current = startAmbientLayer(key, findGain(volume) * PREVIEW_GAIN);
    setIsPlaying(layer.current !== null);
  };
  useEffect(() => layer.current?.setVolume(findGain(volume) * PREVIEW_GAIN), [volume]);
  useEffect(() => {
    const stopHidden = () => document.hidden && stop();
    document.addEventListener("visibilitychange", stopHidden);
    return () => {
      document.removeEventListener("visibilitychange", stopHidden);
      layer.current?.stop();
    };
  }, []);
  return <div className="grid"><PanelButton icon={isPlaying ? Square : Volume2} tone={isPlaying ? "main" : undefined} onClick={isPlaying ? stop : play}>{isPlaying ? "Зупинити" : "Прослухати"}</PanelButton></div>;
}

export function LeverFields({ node }: { node: PropNode }) {
  const editor = useEditor();
  const nodes = useEditorState((state) => state.document.nodes);
  const { pulls } = node;
  if (!pulls && (PLANTS as readonly string[]).includes(node.model)) return null;
  const set = (next: string[] | undefined) => void changeNodes(editor, "Важіль", [node], () => patchNode(node, { pulls: next }));
  return (
    <>
      <SwitchField label="Це важіль" isChecked={!!pulls} onChange={(isLever) => set(isLever ? [] : undefined)} />
      {pulls ? (
        <>
          {pulls.length ? null : <p className="text-sm text-slate-400">Ще нічого не перемикає. Вкажіть двері, вікна, люки чи лампи.</p>}
          <ul aria-label="Що перемикає" className={pulls.length ? "space-y-1" : "hidden"}>
            {pulls.map((key) => {
              const name = findPulled(nodes, key)?.name ?? "Цього вже немає";
              return <li key={key} className="flex items-center gap-2 text-sm text-slate-200"><span className="min-w-0 flex-1 truncate">{name}</span><IconButton icon={X} label={`Не перемикати: ${name}`} onClick={() => set(pulls.filter((other) => other !== key))} /></li>;
            })}
          </ul>
          <LinkButton node={node}>Вказати, що перемикає</LinkButton>
        </>
      ) : null}
    </>
  );
}

function LinkButton({ node, children }: { node: WorldNode; children: string }) {
  const editor = useEditor();
  const isLinking = useEditorState((state) => state.isLinking);
  return <div className="grid"><PanelButton icon={Crosshair} tone={isLinking ? "main" : undefined} onClick={() => (isLinking ? editor.returnTool() : editor.startLinking(node.id))}>{isLinking ? "Досить" : children}</PanelButton></div>;
}
