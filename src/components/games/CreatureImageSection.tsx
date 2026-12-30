"use client";

import { useState } from "react";
import { ImagePlus } from "lucide-react";
import { ContentImage, useIsArtHidden } from "@/components/no-ai/ContentImage";
import { Button } from "@/components/ui/button";
import { setCreatureTokenImagesAction } from "@/lib/actions/game-token-images";
import { cn } from "@/lib/utils";
import { buildCreatureInitials, type MapCreatureView } from "@/rules/game-map-creatures";
import { NO_TOKEN_IMAGES, type TokenImages } from "@/rules/token-images";
import { useCutoutImage } from "./token-cutout";
import { TokenImagesEditor, type ImageSlot } from "./TokenImagesEditor";

export type CutoutControl = { value: boolean; onChange: (isCutout: boolean) => void };
type Props = { sessionId: number; creature: MapCreatureView; cutout: CutoutControl };

export function CreatureImageSection({ sessionId, creature, cutout }: Props) {
  const [isEditorOpen, setEditorOpen] = useState(false);
  const mapUrl = creature.tokenArt?.url ?? creature.imageUrl;
  const isMapRound = creature.tokenArt?.isRound ?? creature.isRoundImage;
  const { isCutout: hasTransparentArt, inspectImage } = useCutoutImage(mapUrl);
  const canChooseLook = hasTransparentArt && !isMapRound;
  return (
    <section aria-label="Вигляд на мапі" className="grid gap-3 rounded-xl border border-white/10 p-3">
      <div className="flex items-center gap-3">
        <TokenPreview label={creature.label} src={mapUrl} isRound={isMapRound} isCutout={canChooseLook && cutout.value} onLoad={inspectImage} />
        <div className="min-w-0">
          <p className="text-sm text-slate-200">Вигляд на мапі</p>
          <p className="text-sm text-slate-400">{creature.customName ? "Для всіх істот з цим імʼям" : "Для всіх таких істот без власного імені"}. Статблок лишається.</p>
        </div>
      </div>
      {canChooseLook ? <TokenLookPicker cutout={cutout} /> : null}
      <Button type="button" variant="outline" aria-expanded={isEditorOpen} onClick={() => setEditorOpen(!isEditorOpen)} className="h-11 gap-2">
        <ImagePlus className="h-4 w-4" aria-hidden />
        {isEditorOpen ? "Згорнути" : "Токени й портрет"}
      </Button>
      {isEditorOpen ? <CreatureImagesEditor sessionId={sessionId} creature={creature} /> : null}
    </section>
  );
}

export function CreaturePortraitButton({ sessionId, creature }: Omit<Props, "cutout">) {
  const [isOpen, setOpen] = useState(false);
  return (
    <div className={cn("min-w-0 space-y-2", isOpen && "basis-full")}>
      <Button type="button" variant="outline" onClick={() => setOpen(!isOpen)} aria-expanded={isOpen} className="h-11 gap-2">
        <ImagePlus aria-hidden className="size-4" />
        {isOpen ? "Згорнути вибір портрета" : "Змінити портрет"}
      </Button>
      {isOpen ? <CreatureImagesEditor sessionId={sessionId} creature={creature} slots={PORTRAIT_ONLY} /> : null}
    </div>
  );
}

const PORTRAIT_ONLY: readonly ImageSlot[] = ["portrait"];

function CreatureImagesEditor({ sessionId, creature, slots }: Omit<Props, "cutout"> & { slots?: readonly ImageSlot[] }) {
  const images = creature.tokenImages ?? buildSingleImageSet(creature.customImageKey);
  const save = (next: TokenImages, wornKey: string | null) => setCreatureTokenImagesAction(sessionId, creature.id, next, wornKey);
  return <TokenImagesEditor owner="creature" images={images} wornKey={creature.customImageKey} slots={slots} save={save} />;
}

const buildSingleImageSet = (imageKey: string | null): TokenImages => (imageKey ? { ...NO_TOKEN_IMAGES, map: [imageKey] } : NO_TOKEN_IMAGES);

type PreviewProps = { label: string; src: string | null; isRound: boolean; isCutout: boolean; onLoad: (image: HTMLImageElement) => void };

function TokenPreview({ label, src, isRound, isCutout, onLoad }: PreviewProps) {
  const isArtHidden = useIsArtHidden(src, "manual");
  return (
    <div className={cn("relative h-14 w-14 shrink-0", !isCutout && "overflow-hidden rounded-full border-2 border-white/20 bg-slate-900")}>
      {src && !isArtHidden ? (
        <ContentImage src={src} alt="" provenance="manual" fill sizes="56px" onLoad={(event) => onLoad(event.currentTarget)} className={isRound || isCutout ? "object-contain" : "object-cover object-top"} />
      ) : (
        <span aria-hidden className="grid h-full w-full place-items-center font-rpg-display text-slate-100">{buildCreatureInitials(label)}</span>
      )}
    </div>
  );
}

const LOOK_CHOICES = [{ isCutout: false, label: "Токен" }, { isCutout: true, label: "Прозорий" }];

function TokenLookPicker({ cutout }: { cutout: CutoutControl }) {
  return (
    <div role="group" aria-label="Форма токена" className="grid grid-cols-2 gap-1.5">
      {LOOK_CHOICES.map(({ isCutout, label }) => (
        <button key={label} type="button" aria-pressed={cutout.value === isCutout} onClick={() => cutout.onChange(isCutout)} className={cn("h-11 rounded-xl border text-sm", cutout.value === isCutout ? "border-white/30 bg-white/10 text-slate-100" : "border-white/10 text-slate-400 hover:text-slate-200")}>
          {label}
        </button>
      ))}
    </div>
  );
}
