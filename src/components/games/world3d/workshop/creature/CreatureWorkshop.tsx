"use client";

import { Bone, Box, Droplet, PawPrint, Play, Ruler, UserRound, type LucideIcon } from "lucide-react";
import { useSession } from "next-auth/react";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { setMapCreatureImageAction } from "@/lib/actions/game-token-images";
import type { MapCreatureView } from "@/rules/game-map-creatures";
import { findCreatureModel } from "@/rules/world3d/creatures/creature-registry";
import { CREATURE_PARTS, type CreaturePart, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { changeBody, isSameCreature, PART_NAMES } from "@/rules/world3d/workshop/creature-look";
import { changeCreatureLook, changeCreatureModel, LibraryRefusal } from "../../assets/library-client";
import { LIVING, ModelShelf } from "../import/ModelShelf";
import type { UserId } from "../look-shelf";
import { LookStage } from "../LookStage";
import type { LookViewer, LookViews, OpenStudio } from "../look-viewer";
import { Notice, showProblem, WorkshopFrame, type WorkshopTab } from "../WorkshopFrame";
import { BodyPanel, DyePanel, MotionPanel, PartsPanel, SizePanel } from "./CreaturePanels";
import { CreatureStudio, type CreatureMeasure } from "./creature-studio";
import { useCreatureDraft } from "./use-creature-draft";

const VIEWS: LookViews = {
  front: { label: "Спереду", shot: { height: 0.5, yaw: 0.45, pitch: 0.12, distance: 6 } }, profile: { label: "Профіль", shot: { height: 0.5, yaw: Math.PI / 2, pitch: 0.08, distance: 6 } },
  back: { label: "Ззаду", shot: { height: 0.5, yaw: Math.PI + 0.4, pitch: 0.16, distance: 6 } }, face: { label: "Голова", shot: { height: 0.5, yaw: 0.35, pitch: 0.06, distance: 2.4 } },
  field: { label: "Як на полі", shot: { height: 0.5, yaw: 0.6, pitch: 0.82, distance: 24 } },
};

export type CreatureWorkshopProps = {
  world: { sessionId: number; sceneId: number };
  creature: Pick<MapCreatureView, "id" | "label" | "creatureKey" | "tokenSize" | "customImageKey" | "imageUrl">;
  /// Розмір учасника світу: від нього залежить модель із бестіарію.
  size: string;
  /// Рецепт, який зараз видно на полі; null — там фігурка, картинка або файл-модель.
  shown: CreatureRecipe | null;
  /// На полі людиноподібна постать виду, а не фігурка з портретом.
  isStandingAsHero: boolean;
  /// Файл-модель, призначена істоті.
  modelId: number | null;
  modelVersion: number | null;
  onSaved: () => void;
  onImageChange: () => void;
};

export function CreatureWorkshop(props: CreatureWorkshopProps) {
  const userId = useSession().data?.user?.id ?? null;
  return <Workshop key={userId} userId={userId} {...props} />;
}

function Workshop({ userId, ...props }: CreatureWorkshopProps & { userId: UserId }) {
  const { creature, size, shown } = props;
  const bestiary = findCreatureModel(creature.creatureKey, size);
  const base = shown ?? bestiary;
  const draft = useCreatureDraft(userId, creature.id, base);
  const { now, change } = draft;
  const [isBefore, setIsBefore] = useState(false);
  const [viewer, setViewer] = useState<LookViewer<CreatureRecipe> | null>(null);
  const [measure, setMeasure] = useState<CreatureMeasure | null>(null);
  const [lost, setLost] = useState<CreaturePart[]>([]);
  const { isSaving, save } = useSaving(props.onSaved);
  const openStudio: OpenStudio<CreatureRecipe> = useCallback((canvas, quality) => new CreatureStudio(canvas, quality, setMeasure), []);
  const edit = (look: CreatureRecipe, tag?: string) => (setIsBefore(false), setLost([]), change(look, tag));
  const put = (recipe: CreatureRecipe | null) => save(async () => {
    await changeCreatureLook(props.world, creature.id, recipe);
    draft.forget();
  });
  const isHidden = creature.customImageKey !== null || props.modelId !== null;
  const buildTab = (name: string, icon: LucideIcon, panel: WorkshopTab["panel"], reset?: CreatureRecipe | null): WorkshopTab => ({ name, icon, panel, ...(reset && !isSameCreature(reset, now) ? { reset: () => edit(reset) } : {}) });
  const tabs = [
    buildTab("Тіло", PawPrint, (
      <>
        <BodyPanel look={now} change={edit} onLost={setLost} />
        {lost.length ? <p role="status" className="text-sm text-amber-100">Не пасує до цього тіла й зникло: {lost.map((part) => PART_NAMES[part].toLowerCase()).join(", ")}. Кнопка «Скасувати зміну» поверне все, як було.</p> : null}
        {bestiary && !isSameCreature(now, bestiary) ? <Button type="button" variant="outline" onClick={() => edit(bestiary)} className="h-11 w-full">Як у бестіарії</Button> : null}
        {!bestiary && shown ? <Button type="button" variant="outline" disabled={isSaving} onClick={() => put(null)} className="h-11 w-full">Прибрати вигляд із майстерні</Button> : null}
      </>
    ), base && now && changeBody(now, base.body).recipe),
    ...(now ? [
      buildTab("Частини", Bone, <PartsPanel look={now} change={edit} />, base?.body === now.body ? { ...copyParts(base), dyes: now.dyes, scale: now.scale } : null),
      buildTab("Колір", Droplet, <DyePanel look={now} change={edit} />, base && { ...now, dyes: base.dyes }),
      buildTab("Розмір", Ruler, <SizePanel look={now} change={edit} settle={draft.settle} measure={measure} tokenSize={creature.tokenSize} />, base && { ...now, scale: base.scale }),
      buildTab("Рух", Play, <MotionPanel play={(act) => viewer?.play(act)} />),
    ] : []),
    buildTab("Модель", Box, creature.customImageKey === null
      ? <ModelShelf use={{ label: "Дати істоті", purposes: LIVING, run: ({ assetId }) => save(() => changeCreatureModel(props.world, creature.id, assetId)) }} usedId={props.modelId} usedVersion={props.modelVersion} />
      : <p className="text-sm text-slate-400">Поки істота показана вашою картинкою, модель на полі не видно. Приберіть картинку, і її можна буде обрати.</p>),
  ];
  return (
    <WorkshopFrame
      title={creature.label} status={describeField(props, isSameCreature(now, shown))} canUndo={draft.canUndo} canRedo={draft.canRedo} undo={draft.undo} redo={draft.redo}
      apply={{ label: isSaving ? "Застосовуємо…" : "Застосувати", isDisabled: !now || isSaving || isHidden || isSameCreature(now, shown), run: () => put(isSameCreature(now, bestiary) ? null : now) }}
      notice={isHidden ? <Cover {...props} isSaving={isSaving} save={save} /> : null}
      stage={now ? <LookStage look={isBefore && base ? base : now} name={creature.label} views={VIEWS} openStudio={openStudio} isBefore={isBefore} onBefore={base ? setIsBefore : undefined} onViewer={setViewer} /> : <BodilessStage {...props} />}
      tabs={tabs}
    />
  );
}

const copyParts = (recipe: CreatureRecipe): CreatureRecipe => ({ body: recipe.body, dyes: recipe.dyes, scale: recipe.scale, ...Object.fromEntries(CREATURE_PARTS.flatMap((part) => (recipe[part] ? [[part, recipe[part]]] : []))) });

/// Тіло ще не вибране: замість чужої моделі показуємо те, що знаємо про істоту на полі.
function BodilessStage({ creature, modelId, isStandingAsHero }: CreatureWorkshopProps) {
  return (
    <section aria-label={`Перегляд: ${creature.label}`} className="flex min-h-0 min-w-0 flex-1 flex-col items-center gap-3 overflow-y-auto bg-slate-900 p-4 text-center [justify-content:safe_center]">
      <span className="grid h-32 w-32 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-slate-950 sm:h-40 sm:w-40">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {creature.imageUrl ? <img src={creature.imageUrl} alt="" width={160} height={160} className="h-full w-full object-cover" /> : <UserRound className="h-14 w-14 text-slate-500" aria-hidden />}
      </span>
      <p className="max-w-xs text-sm text-slate-200">{describeBodiless(creature.customImageKey !== null || modelId !== null, isStandingAsHero)}</p>
    </section>
  );
}

function describeBodiless(isCovered: boolean, isStandingAsHero: boolean): string {
  if (isCovered) return "Вигляду з майстерні ця істота ще не має. Виберіть тіло, щоб його скласти.";
  if (isStandingAsHero) return "Зараз на полі людиноподібна постать. Щоб замінити її звіром чи чудовиськом, виберіть тіло й натисніть «Застосувати».";
  return "Зараз на полі фігурка з портретом: власної 3D-моделі ця істота не має. Щоб поставити замість неї модель, виберіть тіло й натисніть «Застосувати».";
}

function describeField({ creature, modelId, shown, isStandingAsHero }: CreatureWorkshopProps, isApplied: boolean): string {
  if (creature.customImageKey !== null) return "На полі ваша картинка";
  if (modelId !== null) return "На полі ваша модель";
  if (shown) return isApplied ? "На полі саме такий вигляд" : "Не застосовано. Чернетка на цьому пристрої";
  return isStandingAsHero ? "На полі людиноподібна постать" : "На полі фігурка з портретом";
}

type Save = (work: () => Promise<unknown>) => Promise<void>;

function useSaving(onSaved: () => void) {
  const [isSaving, setSaving] = useState(false);
  const save: Save = async (work) => {
    setSaving(true);
    try {
      await work();
      onSaved();
    } catch (error) {
      showProblem(error instanceof LibraryRefusal ? error.message : "Не вдалося зберегти. Перевірте звʼязок і спробуйте ще раз: чернетка на місці.");
    } finally {
      setSaving(false);
    }
  };
  return { isSaving, save };
}

/// Картинка майстра, а за нею файл-модель закривають вигляд із майстерні: кажемо це прямо й даємо їх прибрати.
function Cover({ world, creature, onImageChange, isSaving, save }: CreatureWorkshopProps & { isSaving: boolean; save: Save }) {
  const removeImage = async () => {
    const reply = await setMapCreatureImageAction(world.sessionId, creature.id, null);
    if (!reply.ok) throw new LibraryRefusal(400, "image", reply.error);
    onImageChange();
  };
  const isImage = creature.customImageKey !== null;
  return (
    <Notice text={isImage ? "На полі ця істота показана вашою картинкою. Модель побачать, коли ви приберете картинку." : "На полі ця істота показана вашою моделлю з файлу. Вигляд із майстерні побачать, коли ви її приберете."}>
      <Button type="button" variant="outline" disabled={isSaving} onClick={() => save(isImage ? removeImage : () => changeCreatureModel(world, creature.id, null))} className="h-11">{isImage ? "Прибрати картинку" : "Прибрати модель"}</Button>
    </Notice>
  );
}
