"use client";

import { useEffect, useRef, useState } from "react";
import { Box, Copy, Grid2x2, ImagePlus, Library, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { copySceneToCampaignAction, deleteGameSceneAction } from "@/lib/actions/game-sessions";
import { shrinkDetailedMapForUpload, shrinkScreenshotForUpload } from "@/lib/components/portrait/resize-image";
import { ACCEPTED_IMAGE_MIME_TYPES, MAX_IMAGE_UPLOAD_BYTES, MAX_MAP_UPLOAD_BYTES } from "@/lib/media-upload-limits";
import { buildMediaImageUrl } from "@/lib/media-url";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import type { LibraryMap } from "@/lib/refs/map-library";
import { LIGHT_LIMITS } from "@/rules/game-lighting";
import { GAME_SCENE_LIMITS, findAutoSceneName, type GameSceneListItem } from "@/rules/game-scenes";
import { countWallSegments, WALL_LIMITS } from "@/rules/game-walls";
import { parseUvttScene, UVTT_FILE_EXTENSIONS, UVTT_FILE_PATTERN, type SceneLayout, type UvttFailure } from "@/rules/uvtt-import";
import { WORLD_TEMPLATES, WORLD_TEMPLATE_NAMES, type WorldTemplate } from "@/rules/world3d/template-names";
import { BLANK_MAP_CELLS, buildBlankMapLayout, drawBlankMap, INITIAL_BLANK_MAP, parseBlankMapSize, type BlankMapDraft } from "./blank-map";
import { CampaignScenePicker } from "./CampaignScenePicker";
import { FlatSceneToWorld } from "./FlatSceneToWorld";
import { MapLibraryPicker, MapQuickPicks, useMapLibrary, type LibraryState } from "./MapLibraryPicker";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { saveScene } from "./save-scene";
import { useBusyAction } from "./use-busy-action";
import { useFileDrop } from "./use-file-drop";

type UploadChoice = { kind: "upload"; source: Blob; file: Blob; isDetailed: boolean; label: string; previewUrl: string; layout: SceneLayout | null };
type MapChoice = UploadChoice | { kind: "library"; map: LibraryMap } | { kind: "blank"; draft: BlankMapDraft } | { kind: "world"; template: WorldTemplate };

const UVTT_ERRORS: Record<UvttFailure | "edit_scene", string> = {
  bad_file: "Файл не схожий на експорт Universal VTT",
  no_image: "У файлі немає картинки мапи",
  too_many_walls: `У файлі понад ${WALL_LIMITS.segmentsPerScene} відрізків стін — більше сцена не вміщує. Спростіть стіни в редакторі мапи й експортуйте файл ще раз`,
  too_many_lights: `У файлі понад ${LIGHT_LIMITS.perScene} джерел світла — більше сцена не вміщує. Приберіть зайві в редакторі мапи й експортуйте файл ще раз`,
  edit_scene: "Мапу зі стінами відкрийте як нову сцену",
};

type SceneFormDialogProps = { sessionId: number; scene: GameSceneListItem | null; folders: string[]; canBuildWorlds: boolean; open: boolean; onOpenChange: (open: boolean) => void };

export function SceneFormDialog({ sessionId, scene, folders, canBuildWorlds, open, onOpenChange }: SceneFormDialogProps) {
  const library = useMapLibrary(open);
  const isCreatingRef = useRef(false);
  return (
    <Dialog open={open} onOpenChange={(next) => (next || !isCreatingRef.current) && onOpenChange(next)}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[90dvh] scroll-pb-24 flex-col overflow-y-auto bg-slate-950 sm:max-w-2xl">
        <DialogTitle className="pr-10 normal-case leading-10 tracking-normal">{scene ? "Сцена" : "Нова сцена"}</DialogTitle>
        {open ? <SceneForm sessionId={sessionId} scene={scene} folders={folders} canBuildWorlds={canBuildWorlds} library={library} onCreatingChange={(isCreating) => { isCreatingRef.current = isCreating; }} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type SceneFormProps = { sessionId: number; scene: GameSceneListItem | null; folders: string[]; canBuildWorlds: boolean; library: LibraryState; onCreatingChange: (isCreating: boolean) => void; onDone: () => void };

function SceneForm({ sessionId, scene, folders, canBuildWorlds, library, onCreatingChange, onDone }: SceneFormProps) {
  const router = useModeRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(scene?.name ?? "");
  const [folder, setFolder] = useState(scene?.folder ?? "");
  const [isNameMissing, setIsNameMissing] = useState(false);
  const [autoName, setAutoName] = useState<string | null>(null);
  const [choice, setChoice] = useState<MapChoice | null>(null);
  useRevokedPreview(choice);
  const [isPickingFromLibrary, setIsPickingFromLibrary] = useState(false);
  const [isPickingFromCampaign, setIsPickingFromCampaign] = useState(false);
  const [isBuildingWorld, setIsBuildingWorld] = useState(false);
  const { isBusy, run } = useBusyAction(() => {
    router.refresh();
    onDone();
  });
  const [isDetailed, setIsDetailed] = useState(true);
  const [isShrinking, setIsShrinking] = useState(false);

  const shrinkMap = async (source: Blob, detailed: boolean) => {
    setIsShrinking(true);
    try {
      const shrunk = detailed ? await shrinkDetailedMapForUpload(source) : await shrinkScreenshotForUpload(source);
      if (shrunk.size <= (detailed ? MAX_MAP_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES)) return shrunk;
      toast.error("Картинка завелика навіть після стискання");
    } catch {
      toast.error("Не вдалося прочитати картинку");
    } finally {
      setIsShrinking(false);
    }
    return null;
  };

  const chooseFile = async (file: File) => {
    const imported = UVTT_FILE_PATTERN.test(file.name) ? (scene ? ({ ok: false, error: "edit_scene" } as const) : await readUvttFile(file)) : null;
    if (imported && !imported.ok) return void toast.error(UVTT_ERRORS[imported.error]);
    const source = imported ? decodeImportedImage(imported.value.imageBase64) : file;
    if (!source) return void toast.error("Не вдалося прочитати картинку");
    const shrunk = await shrinkMap(source, isDetailed);
    if (shrunk) setChoice({ kind: "upload", source, file: shrunk, isDetailed, label: file.name, previewUrl: URL.createObjectURL(shrunk), layout: imported ? toLayout(imported.value) : null });
  };

  const drop = useFileDrop((file) => void chooseFile(file));

  const changeDetail = async (upload: UploadChoice, detailed: boolean) => {
    setIsDetailed(detailed);
    const shrunk = await shrinkMap(upload.source, detailed);
    if (shrunk) setChoice({ ...upload, file: shrunk, isDetailed: detailed });
  };

  const pickLibraryMap = (map: LibraryMap) => {
    setChoice({ kind: "library", map });
    setIsPickingFromLibrary(false);
    const suggested = findAutoSceneName(name, autoName, map.name);
    if (suggested === null) return;
    setName(suggested);
    setAutoName(suggested);
  };

  const save = async () => {
    if (!name.trim()) {
      setIsNameMissing(true);
      nameInputRef.current?.focus();
      return;
    }
    if (scene?.hasMap && choice && !(await askToConfirm({ title: "Замінити мапу?", description: "Істоти й герої цієї сцени зійдуть з мапи в ряд під нею.", confirmLabel: "Замінити" }))) return;
    void run(async () => {
      const form = await buildSceneForm({ scene, name, folder, choice });
      if (!form) return { ok: false as const, error: "Не вдалося намалювати порожню мапу" };
      const result = await saveScene(sessionId, form);
      if (!result.ok) return result;
      if (!scene) captureGameEvent("game_scene_created", { source: choice?.kind ?? "none" });
      if (!scene && choice?.kind === "upload" && choice.layout) captureGameEvent("game_uvtt_imported", countLayout(choice.layout));
      if (scene && choice) captureGameEvent("game_map_changed", { has_map: true });
      return result;
    });
  };

  const remove = async () => {
    if (!scene) return;
    if (!(await askToConfirm({ title: `Видалити сцену «${scene.name}»?`, description: "Її мапа, істоти й токени героїв зникнуть.", confirmLabel: "Видалити", isDestructive: true }))) return;
    void run(async () => {
      const result = await deleteGameSceneAction(sessionId, scene.id);
      if (result.ok) captureGameEvent("game_scene_deleted", {});
      return result;
    });
  };

  const copyFromCampaign = (sourceSceneId: number) =>
    run(async () => {
      const result = await copySceneToCampaignAction(sessionId, sourceSceneId);
      if (result.ok) captureGameEvent("game_scene_created", { source: "campaign" });
      return result;
    });

  const showsNameError = isNameMissing && !name.trim();
  const isBlankSizeWrong = choice?.kind === "blank" && !parseBlankMapSize(choice.draft);
  const chosenSlug = choice?.kind === "library" ? choice.map.slug : null;
  if (isPickingFromLibrary) {
    return <MapLibraryPicker library={library} chosenSlug={chosenSlug} onBack={() => setIsPickingFromLibrary(false)} onPick={pickLibraryMap} />;
  }
  if (isPickingFromCampaign) {
    return <CampaignScenePicker sessionId={sessionId} isBusy={isBusy} onBack={() => setIsPickingFromCampaign(false)} onPick={(sceneId) => void copyFromCampaign(sceneId)} />;
  }
  if (scene && isBuildingWorld) {
    return <FlatSceneToWorld sessionId={sessionId} sceneId={scene.id} onBack={() => setIsBuildingWorld(false)} onDone={onDone} onCreatingChange={onCreatingChange} />;
  }
  return (
    <form onSubmit={(event) => { event.preventDefault(); save(); }} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="game-scene-name" className="text-sm font-semibold text-slate-200">Назва сцени</label>
        <Input id="game-scene-name" ref={nameInputRef} value={name} onChange={(event) => setName(event.target.value)} maxLength={GAME_SCENE_LIMITS.name} placeholder="Наприклад, Лісова дорога" aria-invalid={showsNameError} aria-describedby={showsNameError ? "game-scene-name-error" : undefined} className={cn("h-12 text-base", showsNameError && "border-rose-400/70")} />
        {showsNameError ? <p id="game-scene-name-error" role="alert" className="text-sm text-rose-200">Вкажіть назву сцени.</p> : null}
      </div>
      <div className="space-y-2">
        <label htmlFor="game-scene-folder" className="text-sm font-semibold text-slate-200">Папка</label>
        <Input id="game-scene-folder" list="game-scene-folders" value={folder} onChange={(event) => setFolder(event.target.value)} maxLength={GAME_SCENE_LIMITS.name} placeholder="Без папки" className="h-12 text-base" />
        <datalist id="game-scene-folders">{folders.map((name) => <option key={name} value={name} />)}</datalist>
      </div>
      {scene?.isWorld ? null : (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-200">{scene ? "Нова мапа" : "Мапа"}</p>
          <MapQuickPicks library={library} chosenSlug={chosenSlug} onPick={pickLibraryMap} />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} {...drop.bindDrop} title="Натисніть або перетягніть файл сюди" className={cn("h-12 gap-2 text-base", drop.isOver && "border-amber-300 bg-amber-300/10")}>
              <ImagePlus className="h-4 w-4" aria-hidden />
              Завантажити
            </Button>
            <Button type="button" variant="outline" onClick={() => setIsPickingFromLibrary(true)} className="h-12 gap-2 text-base">
              <Library className="h-4 w-4" aria-hidden />
              Усі мапи
            </Button>
            {scene ? null : (
              <>
                <Button type="button" variant="outline" onClick={() => setChoice({ kind: "blank", draft: INITIAL_BLANK_MAP })} className="h-12 gap-2 text-base">
                  <Grid2x2 className="h-4 w-4" aria-hidden />
                  Порожня мапа
                </Button>
                <Button type="button" variant="outline" onClick={() => setIsPickingFromCampaign(true)} className="h-12 gap-2 text-base">
                  <Copy className="h-4 w-4" aria-hidden />
                  З кампанії
                </Button>
                {canBuildWorlds ? (
                  <Button type="button" variant="outline" onClick={() => setChoice({ kind: "world", template: "mill" })} className="col-span-2 h-12 gap-2 text-base">
                    <Box className="h-4 w-4" aria-hidden />
                    3D-світ
                  </Button>
                ) : null}
              </>
            )}
          </div>
          <input ref={fileInputRef} type="file" accept={scene ? ACCEPTED_IMAGE_MIME_TYPES : `${ACCEPTED_IMAGE_MIME_TYPES},${UVTT_FILE_EXTENSIONS}`} className="hidden" aria-label="Картинка мапи" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void chooseFile(file); }} />
          {choice?.kind === "blank" ? (
            <BlankMapFields draft={choice.draft} isWrong={isBlankSizeWrong} onChange={(draft) => setChoice({ kind: "blank", draft })} onClear={() => setChoice(null)} />
          ) : choice?.kind === "world" ? (
            <WorldFields template={choice.template} onChange={(template) => setChoice({ kind: "world", template })} onClear={() => setChoice(null)} />
          ) : choice ? (
            <ChosenMap choice={choice} onClear={() => setChoice(null)} />
          ) : (
            <p className="text-sm text-slate-300">{scene ? (scene.hasMap ? "Лишиться поточна мапа." : "У сцени ще немає мапи.") : "Файл Universal VTT (.uvtt, .dd2vtt) додасть мапу одразу зі стінами, дверима й світлом. Мапу можна додати й пізніше."}</p>
          )}
          {choice?.kind === "upload" ? <DetailToggle isOn={choice.isDetailed} disabled={isShrinking} onChange={(detailed) => void changeDetail(choice, detailed)} /> : null}
          {scene?.hasMap && choice ? <p className="text-sm text-amber-200">Істоти й герої цієї сцени зійдуть з мапи в ряд під нею.</p> : null}
        </div>
      )}
      {scene?.hasMap && canBuildWorlds ? (
        <Button type="button" variant="outline" onClick={() => setIsBuildingWorld(true)} disabled={isBusy || isShrinking} className="h-12 w-full gap-2 text-base">
          <Box className="h-4 w-4" aria-hidden />
          Створити 3D із цієї сцени
        </Button>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="submit" disabled={isBusy || isShrinking || isBlankSizeWrong} className="h-12 text-base">{isBusy ? "Зберігаємо…" : isShrinking ? "Стискаю мапу…" : scene ? "Зберегти" : "Створити"}</Button>
        {scene?.isActive ? <p className="self-center text-sm text-slate-300">Гравці бачать цю сцену — щоб видалити, спершу покажіть їм іншу.</p> : null}
        {scene && !scene.isActive ? (
          <Button type="button" variant="ghost" onClick={remove} disabled={isBusy} className="h-12 gap-2 text-base text-rose-200">
            <Trash2 className="h-4 w-4" aria-hidden />
            Видалити сцену
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function BlankMapFields({ draft, isWrong, onChange, onClear }: { draft: BlankMapDraft; isWrong: boolean; onChange: (draft: BlankMapDraft) => void; onClear: () => void }) {
  const { min, max } = BLANK_MAP_CELLS;
  return (
    <div className="space-y-2 rounded-lg border border-arcane-300/40 bg-arcane-500/10 p-3">
      <div className="flex items-end gap-3">
        {([["columns", "Стовпців"], ["rows", "Рядів"]] as const).map(([side, label]) => (
          <label key={side} className="grid min-w-0 flex-1 gap-1 text-sm text-slate-200">
            {label}
            <Input type="number" inputMode="numeric" min={min} max={max} value={draft[side]} onChange={(event) => onChange({ ...draft, [side]: event.target.value })} aria-describedby="blank-map-hint" className="h-11 text-base" />
          </label>
        ))}
        <Button type="button" variant="ghost" onClick={onClear} aria-label="Прибрати порожню мапу" title="Прибрати порожню мапу" className="h-11 w-11 shrink-0 p-0 text-slate-300">
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <p id="blank-map-hint" role={isWrong ? "alert" : undefined} className={cn("text-sm", isWrong ? "text-rose-200" : "text-slate-300")}>
        {isWrong ? `Вкажіть від ${min} до ${max} клітинок на кожен бік.` : "Підлогу, кімнати й стіни малюйте на самій мапі інструментом «Місцевість»."}
      </p>
    </div>
  );
}

const WORLD_TEMPLATE_HINTS: Record<WorldTemplate, string> = {
  mill: "Готова місцина: двір, зала, галерея, підвал і вежа. Її можна перебудувати.",
  salt: "Готова місцина: печерні зали, озеро, прірва з мостом і верхній ярус. Її можна перебудувати.",
  empty: "Рівна галявина, де ви все збудуєте самі.",
};

function WorldFields({ template, onChange, onClear }: { template: WorldTemplate; onChange: (template: WorldTemplate) => void; onClear: () => void }) {
  return (
    <fieldset className="space-y-2 rounded-lg border border-arcane-300/40 bg-arcane-500/10 p-3">
      <legend className="sr-only">З чого почати 3D-світ</legend>
      <div className="flex items-start gap-2">
        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
          {WORLD_TEMPLATES.map((name) => (
            <Button key={name} type="button" variant="outline" aria-pressed={template === name} onClick={() => onChange(name)} className={cn("h-11 text-base", template === name && "border-amber-300 bg-amber-300/10")}>
              {WORLD_TEMPLATE_NAMES[name]}
            </Button>
          ))}
        </div>
        <Button type="button" variant="ghost" onClick={onClear} aria-label="Прибрати 3D-світ" title="Прибрати 3D-світ" className="h-11 w-11 shrink-0 p-0 text-slate-300">
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <p className="text-sm text-slate-300">{WORLD_TEMPLATE_HINTS[template]}</p>
    </fieldset>
  );
}

function ChosenMap({ choice, onClear }: { choice: Exclude<MapChoice, { kind: "blank" | "world" }>; onClear: () => void }) {
  const isLibrary = choice.kind === "library";
  const src = isLibrary ? buildMediaImageUrl(choice.map.key, "thumbnail") : choice.previewUrl;
  return (
    <div className="flex items-center gap-3 rounded-lg border border-arcane-300/40 bg-arcane-500/10 p-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- мініатюра з бібліотеки або локальний файл до завантаження */}
      <img src={src} alt="" width={96} height={72} className="aspect-[4/3] w-24 shrink-0 rounded-md bg-white/5 object-cover" />
      <p className="min-w-0 flex-1 text-sm text-slate-100">
        <span className="block text-slate-300">{isLibrary ? "Базова мапа" : `Свій файл · ${formatFileSize(choice.file.size)}`}</span>
        <span className="line-clamp-2 break-words">{isLibrary ? choice.map.name : choice.label}</span>
        {!isLibrary && choice.layout ? <span className="block text-slate-300">{describeLayout(choice.layout)}</span> : null}
      </p>
      <Button type="button" variant="ghost" onClick={onClear} aria-label="Прибрати обрану мапу" title="Прибрати обрану мапу" className="h-11 w-11 shrink-0 p-0 text-slate-300">
        <X className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}

function DetailToggle({ isOn, disabled, onChange }: { isOn: boolean; disabled: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox id="scene-map-detailed" checked={isOn} disabled={disabled} onCheckedChange={(value) => onChange(value === true)} className="mt-0.5 h-5 w-5" aria-describedby="scene-map-detailed-hint" />
      <label htmlFor="scene-map-detailed" className="grid gap-0.5 text-sm text-slate-200">
        {disabled ? "Стискаю…" : "Менше стискати"}
        <span id="scene-map-detailed-hint" className="text-slate-400">Чіткі клітинки навіть на мапах понад 100 клітинок. Файл важчий, тож гравцям вантажиться довше.</span>
      </label>
    </div>
  );
}

function useRevokedPreview(choice: MapChoice | null) {
  const previewUrl = choice?.kind === "upload" ? choice.previewUrl : null;
  useEffect(() => (previewUrl ? () => URL.revokeObjectURL(previewUrl) : undefined), [previewUrl]);
}

async function buildSceneForm({ scene, name, folder, choice }: { scene: GameSceneListItem | null; name: string; folder: string; choice: MapChoice | null }): Promise<FormData | null> {
  const formData = new FormData();
  if (scene) formData.append("sceneId", String(scene.id));
  formData.append("name", name);
  formData.append("folder", folder);
  if (choice?.kind === "world") formData.append("world", choice.template);
  if (choice?.kind === "library") formData.append("library", choice.map.slug);
  if (choice?.kind === "upload") formData.append("file", choice.file, "map.webp");
  if (choice?.kind === "upload" && choice.isDetailed) formData.append("detailed", "1");
  if (choice?.kind === "upload" && choice.layout) formData.append("layout", JSON.stringify(choice.layout));
  if (choice?.kind === "blank") {
    const size = parseBlankMapSize(choice.draft);
    const image = size && (await drawBlankMap(size));
    if (!image) return null;
    formData.append("file", image, "map.png");
    formData.append("detailed", "1");
    formData.append("layout", JSON.stringify(buildBlankMapLayout(size)));
  }
  return formData;
}

async function readUvttFile(file: File) {
  try {
    return parseUvttScene(JSON.parse(await file.text()));
  } catch {
    return { ok: false as const, error: "bad_file" as const };
  }
}

function decodeImportedImage(base64: string): Blob | null {
  try {
    return new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))]);
  } catch {
    return null;
  }
}
const toLayout = ({ grid, lighting, walls, lights }: SceneLayout): SceneLayout => ({ grid, lighting, walls, lights });

function countLayout(layout: SceneLayout) {
  const doors = layout.walls.filter((wall) => wall.kind === "door").length;
  const windows = layout.walls.filter((wall) => wall.kind === "window").length;
  return { walls: countWallSegments(layout.walls) - doors - windows, doors, windows, lights: layout.lights.length };
}

function describeLayout(layout: SceneLayout) {
  const { walls, doors, windows, lights } = countLayout(layout);
  return `Стін: ${walls}, дверей: ${doors}${windows ? `, вікон: ${windows}` : ""}, світла: ${lights}${layout.lighting === "dark" ? " · сцена буде темною" : ""}`;
}

function formatFileSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} КБ` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} МБ`;
}
