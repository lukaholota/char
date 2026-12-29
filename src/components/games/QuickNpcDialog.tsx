"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { ArrowLeft, BookOpen, ImagePlus, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { STATBLOCK_PICK_PARAM, readPickedStatblock, type PickedStatblock } from "@/components/bestiary/RoomCreatureAddPanel";
import { ContentImage } from "@/components/no-ai/ContentImage";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addMapCreaturesAction, listOwnPersAction } from "@/lib/actions/game-sessions";
import { translateValue } from "@/lib/components/characterCreator/infoUtils";
import { buildMediaImageUrl } from "@/lib/media-url";
import { DEFAULT_NPC_STATBLOCK } from "@/lib/refs/npc-statblocks";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { MAP_CREATURE_LIMITS, buildCreatureInitials } from "@/rules/game-map-creatures";
import type { BindablePers } from "@/server/db/game-sessions";
import { BESTIARY_DIALOG_CLASS, BestiaryFrame, MAP_PLACING_HINT, buildBestiaryPickerUrl, type BestiaryEdition } from "./AddMapCreaturesDialog";
import { TokenImageLibrary } from "./CreatureImageSection";

const DEFAULT_STATBLOCK: PickedStatblock = DEFAULT_NPC_STATBLOCK;

/// Імʼя, бік і портрет в одному вікні; статблок — будь-яка істота бестіарію, зокрема хоумбрю, у тому ж вікні.
export function QuickNpcDialog({ sessionId, placingHint = MAP_PLACING_HINT }: { sessionId: number; placingHint?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [statblock, setStatblock] = useState(DEFAULT_STATBLOCK);
  const [pickerEdition, setPickerEdition] = useState<BestiaryEdition | null>(null);
  const isPicking = pickerEdition !== null;
  useEffect(() => {
    if (!isPicking) return;
    const handleMessage = (event: MessageEvent) => {
      const picked = event.origin === window.location.origin ? readPickedStatblock(event.data) : null;
      if (!picked) return;
      setStatblock(picked);
      setPickerEdition(null);
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [isPicking]);
  const openChange = (open: boolean) => {
    setIsOpen(open);
    setPickerEdition(null);
  };
  return (
    <Dialog open={isOpen} onOpenChange={openChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" title="Додати НІПа з власним імʼям: простолюдин, варта, нежить…" className="h-11 gap-1.5 px-3">
          <UserRoundPlus className="h-4 w-4" aria-hidden />
          НІП
        </Button>
      </DialogTrigger>
      <DialogContent onOpenAutoFocus={(event) => {
        event.preventDefault();
        if (event.target instanceof HTMLElement) event.target.focus({ preventScroll: true });
      }} className={pickerEdition ? BESTIARY_DIALOG_CLASS : "max-w-md grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto overscroll-contain bg-slate-950 [&>button.absolute]:h-11 [&>button.absolute]:w-11"}>
        {pickerEdition ? (
          <BestiaryFrame
            heading={
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Button type="button" variant="ghost" size="icon" aria-label="Назад до НІПа" onClick={() => setPickerEdition(null)} className="h-10 w-10 shrink-0">
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                </Button>
                <DialogTitle className="text-base normal-case leading-tight tracking-normal sm:text-lg">Статблок НІПа</DialogTitle>
              </div>
            }
            url={buildBestiaryPickerUrl(sessionId, pickerEdition, STATBLOCK_PICK_PARAM)}
            edition={pickerEdition}
            onEditionChange={setPickerEdition}
          />
        ) : (
          <div className="space-y-1 pr-10">
            <DialogTitle className="normal-case tracking-normal">Новий НІП</DialogTitle>
            <DialogDescription className="text-sm text-slate-400">Гравці бачать лише імʼя та портрет, статблок — ніколи.</DialogDescription>
          </div>
        )}
        {isOpen ? (
          <div hidden={isPicking} className="min-w-0">
            <NpcForm sessionId={sessionId} placingHint={placingHint} statblock={statblock} onStatblockChange={setStatblock} onPickStatblock={() => setPickerEdition(statblock.ruleset === "RULES_2024" ? "2024" : "2014")} onAdded={() => openChange(false)} />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

type FormProps = { sessionId: number; placingHint: string; statblock: PickedStatblock; onStatblockChange: (statblock: PickedStatblock) => void; onPickStatblock: () => void; onAdded: () => void };

function NpcForm({ sessionId, placingHint, statblock, onStatblockChange, onPickStatblock, onAdded }: FormProps) {
  const router = useModeRouter();
  const [name, setName] = useState("");
  const [imageKey, setImageKey] = useState<string | null>(null);
  const [isPickingImage, setIsPickingImage] = useState(false);
  const [isAdding, startAdding] = useTransition();

  const add = (event: FormEvent) => {
    event.preventDefault();
    startAdding(async () => {
      const result = await addMapCreaturesAction(sessionId, { creatureKey: statblock.key, ruleset: statblock.ruleset, count: 1, customName: name, imageKey }).catch(() => null);
      if (!result?.ok) return void toast.error(result?.error ?? "Не вдалося звʼязатися із сервером — спробуйте ще раз");
      toast.success(`${result.value.name} — ${placingHint}`);
      captureGameEvent("game_creatures_added", { count: 1, edition: statblock.ruleset === "RULES_2024" ? "2024" : "2014" });
      router.refresh();
      onAdded();
    });
  };

  const pickImage = async (key: string) => {
    setImageKey(key);
    setIsPickingImage(false);
  };

  return (
    <form onSubmit={add} className="grid gap-4">
      <div className="flex items-end gap-3">
        <NpcPreview label={name.trim() || statblock.name} imageSrc={imageKey ? buildMediaImageUrl(imageKey, "thumbnail") : statblock.imageUrl} />
        <label className="grid min-w-0 flex-1 gap-1 text-sm text-slate-400">
          Імʼя для гравців
          <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={MAP_CREATURE_LIMITS.customNameLength} placeholder="Наприклад, Корчмар" className="h-12 text-base" />
        </label>
      </div>
      <div className="grid gap-1 text-sm text-slate-400">
        <span id="npc-statblock-label">Статблок</span>
        <button type="button" aria-labelledby="npc-statblock-label npc-statblock-name" onClick={onPickStatblock} className="flex min-h-11 items-center gap-2 rounded-lg border border-white/15 bg-slate-950 px-3 text-left text-base text-slate-100 hover:border-white/40">
          <BookOpen className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <span id="npc-statblock-name" className="min-w-0 flex-1 truncate">{statblock.name}</span>
          {statblock.ruleset === "RULES_2024" ? <span className="text-xs text-slate-400">2024</span> : null}
          <span className="text-sm text-slate-400">Змінити</span>
        </button>
        <OwnPersSelect statblock={statblock} onChange={onStatblockChange} />
      </div>
      <div className="grid gap-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" aria-expanded={isPickingImage} onClick={() => setIsPickingImage(!isPickingImage)} className="h-11 gap-2">
            <ImagePlus className="h-4 w-4" aria-hidden />
            {isPickingImage ? "Згорнути" : imageKey ? "Змінити портрет" : "Обрати портрет"}
          </Button>
          {imageKey && !isPickingImage ? <Button type="button" variant="ghost" onClick={() => setImageKey(null)} className="h-11 px-3 text-slate-300">Скинути портрет</Button> : null}
        </div>
        {isPickingImage ? <TokenImageLibrary chosenKey={imageKey} cropTitle="Портрет НІПа" onPick={pickImage} /> : null}
      </div>
      <Button type="submit" disabled={isAdding} className="h-12 text-base">
        {isAdding ? "Додаю…" : "Додати НІПа"}
      </Button>
    </form>
  );
}

/// Важливий НІП на основі листа: його речі й рівні одразу видно у статблоці.
function OwnPersSelect({ statblock, onChange }: { statblock: PickedStatblock; onChange: (statblock: PickedStatblock) => void }) {
  const [options, setOptions] = useState<BindablePers[]>([]);
  useEffect(() => {
    void listOwnPersAction().then((result) => result.ok && setOptions(result.value), () => undefined);
  }, []);
  if (!options.length) return null;
  const choose = (key: string) => {
    const pers = options.find((option) => buildPersKey(option) === key);
    onChange(pers ? { key, name: pers.name, ruleset: pers.ruleset, imageUrl: pers.portraitKey ? buildMediaImageUrl(pers.portraitKey, "thumbnail") : null } : DEFAULT_STATBLOCK);
  };
  return (
    <select aria-label="Статблок із мого персонажа" value={statblock.key.startsWith("pers-") ? statblock.key : ""} onChange={(event) => choose(event.target.value)} className="h-11 w-full min-w-0 rounded-lg border border-white/15 bg-slate-950 px-3 text-base text-slate-100">
      <option value="">Або з мого персонажа…</option>
      {options.map((pers) => <option key={pers.persId} value={buildPersKey(pers)}>{`${pers.name} · ${translateValue(pers.class.name)} ${pers.level}`}</option>)}
    </select>
  );
}

const buildPersKey = (pers: BindablePers) => `pers-${pers.persId}`;

function NpcPreview({ label, imageSrc }: { label: string; imageSrc: string | null }) {
  return (
    <div aria-hidden className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-slate-500 bg-slate-900">
      {imageSrc ? (
        <ContentImage src={imageSrc} alt="" provenance="manual" fill sizes="56px" className="object-cover" />
      ) : (
        <span className="grid h-full w-full place-items-center font-rpg-display text-slate-100">{buildCreatureInitials(label)}</span>
      )}
    </div>
  );
}
