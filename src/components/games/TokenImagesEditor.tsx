"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { ContentImage } from "@/components/no-ai/ContentImage";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import { buildMediaImageUrl } from "@/lib/media-url";
import { cn } from "@/lib/utils";
import { NO_TOKEN_IMAGES, TOKEN_IMAGE_LIMITS, listTokenImageKeys, type TokenImages } from "@/rules/token-images";
import type { ActionResult } from "@/server/game-sessions/game-action";
import { CONNECTION_ERROR, TokenImageLibrary } from "./TokenImageLibrary";

export type ImageSlot = "map" | "portrait" | "lying" | "fallen";
type SingleSlot = Exclude<ImageSlot, "map">;

type Props = {
  owner: "creature" | "hero";
  images: TokenImages;
  wornKey: string | null;
  slots?: readonly ImageSlot[];
  save: (images: TokenImages, wornKey: string | null) => Promise<ActionResult>;
};

const ALL_SLOTS: readonly ImageSlot[] = ["map", "portrait", "lying", "fallen"];
const SLOT_TITLES: Record<ImageSlot, string> = { map: "На мапі", portrait: "Портрет", lying: "Лежить або спить", fallen: "Без свідомості (0 ХП)" };
const SLOT_HINTS: Record<"creature" | "hero", Record<ImageSlot | "emptyMap", string>> = {
  creature: {
    emptyMap: "Поки що — стандартний вигляд. Можна вибрати одразу кілька файлів.",
    map: "Нові такі істоти беруть різні. Торкніться, щоб саме ця носила його.",
    portrait: "Статблок і черга ходів. Без нього — як на мапі.",
    lying: "Коли «Повалений» чи «Непритомний».",
    fallen: "Без нього — як «Лежить або спить».",
  },
  hero: {
    emptyMap: "Поки що — портрет персонажа. Для мапи годиться вид згори на прозорому фоні.",
    map: "Торкніться токена, щоб герой носив його.",
    portrait: "Черга ходів і кидки. Без нього — портрет персонажа.",
    lying: "Коли «Повалений» чи «Непритомний».",
    fallen: "Без нього — як «Лежить або спить».",
  },
};

const revealOpened = (editor: HTMLElement | null) => editor?.scrollIntoView?.({ block: "nearest" });

export function TokenImagesEditor({ owner, images, wornKey, slots = ALL_SLOTS, save }: Props) {
  const router = useModeRouter();
  const [shown, showImages] = useOptimistic({ images, wornKey });
  const [isSaving, startSaving] = useTransition();
  const [openSlot, setOpenSlot] = useState<ImageSlot | null>(slots[0]);
  const change = (next: TokenImages, worn: string | null = null) => startSaving(async () => {
    showImages({ images: next, wornKey: worn ?? shown.wornKey });
    const result = await save(next, worn).catch(() => null);
    if (!result?.ok) return void toast.error(result?.error ?? CONNECTION_ERROR);
    router.refresh();
  });
  const toggle = (slot: ImageSlot) => setOpenSlot(openSlot === slot ? null : slot);
  const addToMap = (keys: string[], worn: string | null) => {
    const added = keys.filter((key) => !shown.images.map.includes(key));
    const room = TOKEN_IMAGE_LIMITS.map - shown.images.map.length;
    if (added.length > room) toast.error(`На мапі — щонайбільше ${TOKEN_IMAGE_LIMITS.map} токенів: приберіть зайві`);
    const map = [...shown.images.map, ...added.slice(0, room)];
    change({ ...shown.images, map }, worn !== null && map.includes(worn) ? worn : null);
  };
  const pickSingle = (slot: SingleSlot, key: string | null) => {
    change({ ...shown.images, [slot]: key });
    setOpenSlot(null);
  };
  const hasOwnImages = listTokenImageKeys(shown.images).length > 0;
  return (
    <div ref={revealOpened} className="grid gap-3" aria-busy={isSaving}>
      {slots.map((slot) => (
        <section key={slot} aria-label={SLOT_TITLES[slot]} className="grid gap-2 border-t border-white/10 pt-3 first:border-t-0 first:pt-0">
          {slot === "map" ? (
            <MapTokens owner={owner} keys={shown.images.map} wornKey={shown.wornKey} isSaving={isSaving} isAdding={openSlot === "map"} onAdd={() => toggle("map")} onWear={(key) => change(shown.images, key)} onRemove={(key) => change({ ...shown.images, map: shown.images.map.filter((other) => other !== key) })} />
          ) : (
            <SlotRow title={SLOT_TITLES[slot]} hint={SLOT_HINTS[owner][slot]} imageKey={shown.images[slot]} isOpen={openSlot === slot} isSaving={isSaving} onOpen={() => toggle(slot)} onClear={() => pickSingle(slot, null)} />
          )}
          {openSlot === slot ? (
            slot === "map" ? (
              <TokenImageLibrary chosenKey={shown.wornKey} cropTitle="Токен на мапу" onPick={async (key) => addToMap([key], key)} onPickMany={async (keys) => addToMap(keys, null)} />
            ) : (
              <TokenImageLibrary chosenKey={shown.images[slot]} cropTitle={SLOT_TITLES[slot]} onPick={async (key) => pickSingle(slot, key)} />
            )
          ) : null}
        </section>
      ))}
      {slots === ALL_SLOTS && (hasOwnImages || shown.wornKey) ? (
        <Button type="button" variant="ghost" disabled={isSaving} onClick={() => change(NO_TOKEN_IMAGES)} className="h-11 justify-self-start px-3 text-slate-300">
          {owner === "creature" ? "Повернути стандартне" : "Повернути портрет персонажа"}
        </Button>
      ) : null}
    </div>
  );
}

type MapTokensProps = { owner: Props["owner"]; keys: string[]; wornKey: string | null; isSaving: boolean; isAdding: boolean; onAdd: () => void; onWear: (key: string) => void; onRemove: (key: string) => void };

function MapTokens({ owner, keys, wornKey, isSaving, isAdding, onAdd, onWear, onRemove }: MapTokensProps) {
  const [wantsToRemove, setWantsToRemove] = useState(false);
  const isRemoving = wantsToRemove && keys.length > 0;
  return (
    <>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p className="text-sm text-slate-200">
          {SLOT_TITLES.map} <span className="tabular-nums text-slate-400">{keys.length}/{TOKEN_IMAGE_LIMITS.map}</span>
        </p>
        {keys.length ? <Button type="button" variant="ghost" onClick={() => setWantsToRemove(!isRemoving)} className="h-11 shrink-0 px-3 text-slate-300">{isRemoving ? "Готово" : "Прибрати зайві"}</Button> : null}
      </div>
      <p className="text-sm text-slate-400">{isRemoving ? "Торкніться токена, щоб прибрати його з набору." : SLOT_HINTS[owner][keys.length ? "map" : "emptyMap"]}</p>
      <div className="grid grid-cols-4 gap-2">
        {keys.map((key, index) => (
          <button key={key} type="button" disabled={isSaving} aria-pressed={isRemoving ? undefined : key === wornKey} aria-label={`${isRemoving ? "Прибрати" : "Надіти"} токен ${index + 1}`} onClick={() => (isRemoving ? onRemove(key) : onWear(key))} className={cn(TILE_CLASS, key === wornKey ? "border-amber-300 ring-1 ring-amber-300" : "border-white/10 hover:border-white/30")}>
            <SlotImage imageKey={key} />
            {isRemoving ? <span className="absolute inset-0 grid place-items-center bg-slate-950/60 text-rose-200"><Trash2 className="h-5 w-5" aria-hidden /></span> : null}
          </button>
        ))}
        {keys.length < TOKEN_IMAGE_LIMITS.map ? (
          <button type="button" aria-expanded={isAdding} aria-label="Додати токен на мапу" onClick={onAdd} className={cn(TILE_CLASS, "grid place-items-center border-dashed text-slate-200", isAdding ? "border-amber-300 bg-amber-300/10" : "border-white/30")}>
            <Plus className="h-5 w-5" aria-hidden />
          </button>
        ) : null}
      </div>
    </>
  );
}

type SlotRowProps = { title: string; hint: string; imageKey: string | null; isOpen: boolean; isSaving: boolean; onOpen: () => void; onClear: () => void };

function SlotRow({ title, hint, imageKey, isOpen, isSaving, onOpen, onClear }: SlotRowProps) {
  return (
    <div className="flex items-center gap-3">
      <button type="button" aria-expanded={isOpen} aria-label={`${title}: ${imageKey ? "замінити" : "вибрати"}`} onClick={onOpen} className={cn(TILE_CLASS, "grid w-14 shrink-0 place-items-center text-slate-200", isOpen ? "border-amber-300" : "border-white/20", !imageKey && "border-dashed")}>
        {imageKey ? <SlotImage imageKey={imageKey} /> : <Plus className="h-5 w-5" aria-hidden />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-200">{title}</p>
        <p className="text-sm text-slate-400">{hint}</p>
      </div>
      {imageKey ? (
        <Button type="button" variant="ghost" size="icon" disabled={isSaving} aria-label={`${title}: прибрати`} onClick={onClear} className="h-11 w-11 shrink-0 text-slate-300">
          <X className="h-4 w-4" aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}

const TILE_CLASS = "relative aspect-square min-h-11 overflow-hidden rounded-xl border bg-slate-900 disabled:opacity-60";

function SlotImage({ imageKey }: { imageKey: string }) {
  return <ContentImage src={buildMediaImageUrl(imageKey, "thumbnail")} alt="" provenance="manual" fill sizes="96px" className="object-contain" />;
}
