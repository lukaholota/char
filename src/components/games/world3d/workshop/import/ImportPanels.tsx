import { FileUp, RotateCcw, RotateCw } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { REOPEN_LABEL, reopenPage } from "@/lib/offline/offer-reopening";
import { ASSET_LICENSES } from "@/rules/world3d/assets/asset-details";
import { CLIP_ACTS, type ClipAct, type ClipActs } from "@/rules/world3d/assets/clip-acts";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import { ASSET_LIMITS, type AssetPurpose } from "@/rules/world3d/assets/limits";
import type { LibraryAsset } from "@/server/db/world-assets";
import { BLENDER_STEPS, findModelFile, hasOwnMaterials, MODEL_FILE_TYPES, needsBlender, needsMeshLook } from "../../assets/open-model-files";
import { listOptions, NumberField, PickField } from "../../editor/panels/fields";
import type { ActName } from "../../motion/hero-motion";
import { FieldGroup, OptionGrid } from "../look-fields";
import { ModelReport } from "./ModelReport";
import type { ImportState } from "./use-import";
import type { Draft } from "./use-upload";

const PURPOSE_NAMES: Record<AssetPurpose, string> = { character: "Герой", creature: "Істота", prop: "Предмет сцени", gear: "Спорядження" };
const UNIT_NAMES = { mm: "Міліметри", cm: "Сантиметри", inch: "Дюйми", m: "Метри" } as const;
const FINISH_NAMES = { matte: "Матова", satin: "Напівматова", metal: "Метал" } as const;
const STAND_NAMES = { none: "Без підставки", round: "Кругла", square: "Квадратна" } as const;
const UP_NAMES = { z: "Вгору — вісь Z", y: "Вгору — вісь Y" } as const;
const ACT_NAMES: Record<ClipAct, string> = { idle: "Стоїть", walk: "Іде", attack: "Бʼє", cast: "Чаклує" };
const NO_CLIP = "";

type PanelProps = { state: ImportState };
export const Problem = ({ text }: { text: string | null }) => (text ? <p role="alert" className="rounded-xl border border-rose-300/30 bg-rose-300/10 p-3 text-sm text-rose-100">{text}</p> : null);

export function FilePanel({ state, purposes }: PanelProps & { purposes: readonly AssetPurpose[] }) {
  const { files, mesh, purpose, problem } = state;
  const id = useId();
  const kind = findModelFile(files)?.kind;
  return (
    <>
      <div>
        <label htmlFor={id} className="flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/20 p-3 text-sm text-slate-200 focus-within:ring-2 focus-within:ring-arcane-300 hover:bg-white/5">
          <FileUp className="h-6 w-6 shrink-0 text-arcane-200" aria-hidden />
          <span className="min-w-0 break-words">{files.length ? files.map(({ name }) => name).join(", ") : "Вибрати файл моделі"}</span>
          <input id={id} type="file" multiple accept={MODEL_FILE_TYPES} onChange={(event) => (state.choose([...(event.target.files ?? [])]), (event.target.value = ""))} className="sr-only" />
        </label>
        <p className="mt-1.5 text-sm text-slate-400">GLB, GLTF, OBJ або STL до {ASSET_LIMITS.sourceBytes / 1024 / 1024} МБ. Для GLTF і OBJ виберіть одразу всі файли: модель, .bin чи .mtl і картинки.</p>
      </div>
      <Problem text={problem} />
      {state.retry ? <Button type="button" onClick={state.retry === "reopen" ? reopenPage : state.openAgain} className="h-11 w-full gap-2"><RotateCcw className="h-4 w-4" aria-hidden />{state.retry === "reopen" ? REOPEN_LABEL : "Спробувати ще раз"}</Button> : null}
      {needsBlender(files) ? <BlenderHelp isOpen /> : null}
      {purposes.length > 1 ? <FieldGroup title="Що це"><OptionGrid label="Що це" value={purpose} options={purposes.map((value) => ({ value, label: PURPOSE_NAMES[value] }))} onChange={state.choosePurpose} /></FieldGroup> : null}
      {kind && needsMeshLook(kind) ? (
        <FieldGroup title="Чого немає у файлі" note="OBJ і STL не кажуть, у яких одиницях їх зроблено. Розмір можна уточнити на наступному кроці.">
          <PickField label="Одиниці" value={mesh.unit} options={listOptions(UNIT_NAMES)} onChange={(unit) => state.setMesh({ ...mesh, unit })} />
          <PickField label="Напрям" value={mesh.up} options={listOptions(UP_NAMES)} onChange={(up) => state.setMesh({ ...mesh, up })} />
          <PickField label="Підставка" value={mesh.stand} options={listOptions(STAND_NAMES)} onChange={(stand) => state.setMesh({ ...mesh, stand })} />
          {hasOwnMaterials(files) ? null : (
            <>
              <PickField label="Поверхня" value={mesh.finish} options={listOptions(FINISH_NAMES)} onChange={(finish) => state.setMesh({ ...mesh, finish })} />
              <label className="flex min-h-11 items-center justify-between gap-2 text-sm text-slate-300">Колір<input type="color" value={mesh.color} onChange={(event) => state.setMesh({ ...mesh, color: event.target.value })} className="h-11 w-16 cursor-pointer rounded-xl border border-white/10 bg-transparent p-1" /></label>
            </>
          )}
        </FieldGroup>
      ) : null}
      {needsBlender(files) ? null : <BlenderHelp />}
    </>
  );
}

const SAMPLES = [{ kind: "blend", size: "0,2 МБ" }, { kind: "fbx", size: "0,9 МБ" }];

const BlenderHelp = ({ isOpen }: { isOpen?: boolean }) => (
  <details open={isOpen} className="text-sm text-slate-300">
    <summary className="flex min-h-11 cursor-pointer items-center">Файл FBX чи BLEND: як зберегти його у GLB</summary>
    <ol className="list-decimal space-y-1 pl-5">{BLENDER_STEPS.map((step) => <li key={step}>{step}</li>)}</ol>
    <p className="mt-3">Зразок для проби: фігура на нашому скелеті з рухами спокою, ходи, бігу, удару, закляття й падіння.</p>
    <div className="mt-2 flex flex-wrap gap-2">
      {SAMPLES.map(({ kind, size }) => <Button key={kind} asChild variant="outline" className="h-11"><a href={`/world3d/samples/holota-figure.${kind}`} download>Завантажити зразок .{kind} · {size}</a></Button>)}
    </div>
    <p className="mt-2 text-slate-400">Фігуру зроблено для цього сайту. Дозвіл CC0: змінюйте й використовуйте вільно.</p>
  </details>
);

const SUSPICIOUS_MM = 50;
const turnQuarter = (value: AssetFit["yaw"]) => ((value + 1) % 4) as AssetFit["yaw"];

export function FitPanel({ state }: PanelProps) {
  const { fit, setFit, checked, purpose } = state;
  const report = checked?.ok ? checked.report : null;
  const heightMm = fit.heightMm ?? report?.sizeMm[1] ?? 1800;
  return (
    <>
      <Problem text={state.problem} />
      <FieldGroup title="Куди дивиться" note="Стрілка на підлозі має бути перед моделлю. Точка опори — середина її низу: нею модель стане на клітинку.">
        <div className="grid grid-cols-2 gap-1.5">
          <Button type="button" variant="outline" onClick={() => setFit({ ...fit, yaw: turnQuarter(fit.yaw) })} className="h-11 gap-2"><RotateCw className="h-4 w-4" aria-hidden />Повернути</Button>
          <Button type="button" variant="outline" onClick={() => setFit({ ...fit, tilt: turnQuarter(fit.tilt) })} className="h-11 gap-2"><RotateCw className="h-4 w-4 -rotate-90" aria-hidden />Нахилити</Button>
        </div>
      </FieldGroup>
      <FieldGroup title="Розмір" note={heightMm < SUSPICIOUS_MM ? "Модель вийшла меншою за 5 см. Мабуть, у файлі інші одиниці: задайте потрібну висоту." : "Поруч стоїть людина зростом 1,8 м, клітинка на підлозі — 5 футів."}>
        <NumberField label="Висота" unit="м" value={heightMm / 1000} min={0.01} max={120} step={0.1} onCommit={(meters) => setFit({ ...fit, heightMm: Math.round(meters * 1000) })} />
        <div className="grid grid-cols-2 gap-1.5">
          <Button type="button" variant="outline" disabled={fit.heightMm === null} onClick={() => setFit({ ...fit, heightMm: null })} className="h-11">Як у файлі</Button>
          <Button type="button" variant="outline" disabled={fit.heightMm === 1800} onClick={() => setFit({ ...fit, heightMm: 1800 })} className="h-11">Людина, 1,8 м</Button>
        </div>
      </FieldGroup>
      {report?.clips.length ? <MotionSource state={state} /> : null}
      {report && checked?.ok ? <ModelReport report={report} phone={checked.phone} purpose={purpose} /> : null}
    </>
  );
}

function MotionSource({ state: { fit, setFit, checked } }: PanelProps) {
  if (!checked?.ok || !checked.report.rig) return null;
  const isHuman = !checked.report.missing?.length;
  return (
    <FieldGroup title="Рухи" note={isHuman ? null : "Рухи кімнати потребують людського скелета."}>
      <OptionGrid label="Рухи" value={fit.motion ?? (checked.report.rig === "file" ? "own" : "library")} options={[{ value: "library", label: "Рухи кімнати", isDisabled: !isHuman }, { value: "own", label: "Рухи з файлу" }]} onChange={(motion) => setFit({ ...fit, motion })} />
    </FieldGroup>
  );
}

export function RightsPanel({ state }: PanelProps) {
  return (
    <>
      <DetailsFields details={state.details} describe={state.describe} />
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl p-2 text-sm text-slate-200 hover:bg-white/5">
        <input type="checkbox" checked={state.hasRights} onChange={(event) => state.setHasRights(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-arcane-300" />
        <span>Підтверджую: я маю право використовувати цю модель у своїх іграх і показувати її гравцям.</span>
      </label>
    </>
  );
}

export const DetailsFields = ({ details, describe }: { details: Draft; describe: (change: Partial<Draft>) => void }) => (
  <>
    <LineField label="Назва в бібліотеці" value={details.name} onChange={(name) => describe({ name })} />
    <LineField label="Автор моделі" value={details.author} onChange={(author) => describe({ author })} />
    <FieldGroup title="Умови використання">
      <OptionGrid label="Умови використання" value={details.license} options={listOptions(ASSET_LICENSES)} onChange={(license) => describe({ license })} />
    </FieldGroup>
    <LineField label={`Сторінка моделі${details.license.startsWith("cc") ? "" : " (необовʼязково)"}`} isAddress value={details.sourceUrl} onChange={(sourceUrl) => describe({ sourceUrl })} />
  </>
);

/// Кожна літера одразу стає незбереженою роботою: Escape посеред набору має спершу запитати.
function LineField({ label, value, isAddress, onChange }: { label: string; value: string; isAddress?: boolean; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block pb-1 text-sm text-slate-300">{label}</label>
      <input id={id} {...(isAddress ? { type: "url", inputMode: "url", maxLength: 500, placeholder: "https://" } : { type: "text", maxLength: 80 })} autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} className="h-11 w-full rounded-xl border border-white/10 bg-slate-950/60 px-3 text-base text-slate-100 outline-none focus-visible:border-arcane-300/60 focus-visible:ring-1 focus-visible:ring-arcane-300/60" />
    </div>
  );
}

const SHOWN_ACTS: Partial<Record<ClipAct, ActName>> = { attack: "slash", cast: "cast" };
type ReadyProps = { model: LibraryAsset; acts: ClipActs | null; isWalking: boolean; isSaving: boolean; onWalk: (isWalking: boolean) => void; play: (act: ActName) => void; onActs: (acts: ClipActs) => void };

export function ReadyPanel({ model: { report, purpose }, acts, isWalking, isSaving, onWalk, play, onActs }: ReadyProps) {
  const canMove = (purpose === "character" || purpose === "creature") && report.rig !== null;
  return (
    <>
      {canMove ? (
        <FieldGroup title="Перевірте рухи">
          <div className="grid grid-cols-2 gap-1.5">
            <Button type="button" variant="outline" aria-pressed={!isWalking} onClick={() => onWalk(false)} className="h-11">Стоїть</Button>
            <Button type="button" variant="outline" aria-pressed={isWalking} onClick={() => onWalk(true)} className="h-11">Іде</Button>
            {(["attack", "cast"] as const).map((act) => <Button key={act} type="button" variant="outline" onClick={() => play(SHOWN_ACTS[act]!)} className="h-11">{ACT_NAMES[act]}</Button>)}
          </div>
        </FieldGroup>
      ) : null}
      {acts ? (
        <FieldGroup title="Який рух коли грати" note={isSaving ? "Зберігаємо…" : null}>
          {CLIP_ACTS.map((act) => (
            <PickField key={act} label={ACT_NAMES[act]} value={acts[act] ?? NO_CLIP} options={[{ value: NO_CLIP, label: "Немає" }, ...report.clips.map(({ name }) => ({ value: name, label: name }))]} onChange={(name) => onActs({ ...acts, [act]: name || null })} />
          ))}
        </FieldGroup>
      ) : null}
      <ModelReport report={report} purpose={purpose} acts={acts} />
    </>
  );
}
