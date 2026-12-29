"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { listSummonSpellsAction, type SummonSpellOption } from "@/lib/actions/game-area-spells";
import { summonMapCreatureAction } from "@/lib/actions/game-sessions";
import { useOwnSheetPersId } from "@/lib/components/game/own-sheet-hero";
import { cancelSummonCast, holdSummonCast, useSummonCastStore } from "@/lib/components/game/summon-cast";
import type { TokenPosition } from "@/rules/game-map";
import { ToolPanel } from "./MapToolbar";
import type { MapTool } from "./use-map-tools";

type Creature = SummonSpellOption["creatures"][number];
/// На пласкій мапі істота одразу стає в findPosition; у 3D-світі onChoose далі питає місце.
type Props = { sessionId: number; casterPersId?: number; onClose: () => void } & ({ findPosition: () => TokenPosition; onChoose?: undefined } | { onChoose: (creature: Creature) => void; findPosition?: undefined });
const CHOICE = "flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-slate-100 hover:bg-white/10 disabled:opacity-50";

/// Фамільяр, скакун чи дух: гравець обирає заклинання й форму, істота стає посеред видимої частини мапи, далі він тягне її сам.
export function SummonPanel({ sessionId, casterPersId, onClose, ...place }: Props) {
  const cast = useSummonCastStore((state) => (state.cast?.sessionId === sessionId ? state.cast : null));
  const sheetPersId = useOwnSheetPersId();
  const persId = casterPersId ?? cast?.sheetPersId ?? sheetPersId;
  const spells = useSummonSpells(sessionId, persId);
  const [pickedEngName, setPickedEngName] = useState<string | null>(null);
  const findSpell = (engName?: string | null) => (Array.isArray(spells) && spells.find((spell) => spell.engName === engName)) || null;
  const chosen = findSpell(cast?.spellEngName) ?? findSpell(pickedEngName);
  const choose = (spell: SummonSpellOption | null) => {
    cancelSummonCast();
    setPickedEngName(spell?.engName ?? null);
  };
  const close = () => {
    cancelSummonCast();
    onClose();
  };
  const [isSending, setIsSending] = useState(false);
  const router = useModeRouter();
  const summon = async (spell: SummonSpellOption, creature: Creature) => {
    if (place.onChoose) return place.onChoose(creature);
    setIsSending(true);
    const held = holdSummonCast();
    const result = await summonMapCreatureAction(sessionId, { spellEngName: spell.engName, creatureKey: creature.key, position: place.findPosition() }, persId).catch(() => null);
    setIsSending(false);
    if (!result?.ok) {
      held.release();
      return void toast.error(result?.error ?? "Не вдалося закликати — спробуйте ще раз");
    }
    held.keep();
    toast.success(`«${result.value.name}» уже на мапі — тягніть токен на потрібне місце`);
    router.refresh();
    close();
  };
  return (
    <ToolPanel title={chosen?.name ?? "Виклик істоти"} onClose={close}>
      {chosen ? <CreatureChoice spell={chosen} isSending={isSending} onPick={(creature) => void summon(chosen, creature)} onBack={place.onChoose ? null : () => choose(null)} /> : <SpellChoice spells={spells} onPick={choose} />}
    </ToolPanel>
  );
}

function useSummonSpells(sessionId: number, persId: number | undefined) {
  const [loaded, setLoaded] = useState<{ persId: number | undefined; spells: SummonSpellOption[] | null } | null>(null);
  useEffect(() => {
    let isCurrent = true;
    void listSummonSpellsAction(sessionId, persId).then((result) => result.ok ? result.value : null).catch(() => null).then((spells) => isCurrent && setLoaded({ persId, spells }));
    return () => {
      isCurrent = false;
    };
  }, [sessionId, persId]);
  return loaded && loaded.persId === persId ? loaded.spells : "loading";
}

function SpellChoice({ spells, onPick }: { spells: SummonSpellOption[] | null | "loading"; onPick: (spell: SummonSpellOption) => void }) {
  if (spells === "loading") return <p className="text-sm text-slate-400">Завантажую заклинання…</p>;
  if (spells === null) return <p className="text-sm text-slate-400">Не вдалося завантажити заклинання — спробуйте ще раз.</p>;
  return (
    <ul aria-label="Заклинання виклику" className="max-h-64 space-y-0.5 overflow-y-auto">
      {spells.map((spell) => (
        <li key={spell.engName}>
          <button type="button" onClick={() => onPick(spell)} className={CHOICE}>
            <span className="min-w-0 flex-1 truncate">{spell.name}</span>
            {spell.isKnown ? <span className="shrink-0 rounded bg-arcane-300/15 px-1.5 text-xs leading-5 text-arcane-100">ваше</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

function CreatureChoice({ spell, isSending, onPick, onBack }: { spell: SummonSpellOption; isSending: boolean; onPick: (creature: Creature) => void; onBack: (() => void) | null }) {
  return (
    <>
      <p className="text-sm leading-snug text-slate-400">{onBack ? "Істота стане посеред мапи, яку ви зараз бачите." : "Далі оберете місце, де істота зʼявиться."} Рухати її, міняти хіти й стани зможете ви, а майстер — прибрати.</p>
      <ul aria-label="Кого закликати" className="max-h-64 space-y-0.5 overflow-y-auto">
        {spell.creatures.map((creature) => (
          <li key={creature.key}>
            <button type="button" disabled={isSending} onClick={() => onPick(creature)} className={CHOICE}>
              <span className="min-w-0 flex-1 truncate">{creature.name}</span>
              {creature.isChainOnly ? <span className="shrink-0 text-xs text-slate-400">Пакт ланцюга</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {onBack ? (
        <Button type="button" variant="ghost" onClick={onBack} className="h-11 gap-2 text-slate-400">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Інше заклинання
        </Button>
      ) : null}
    </>
  );
}

/// Новий каст відкриває «Виклик», а перехід на інший інструмент без істоти його скасовує.
export function useSummonCastTool(sessionId: number, tool: MapTool | null, changeTool: (tool: MapTool) => void) {
  const cast = useSummonCastStore((state) => state.cast);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (cast?.sessionId === sessionId) changeTool("summon");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- панель відкриває лише новий каст
  }, [cast, sessionId]);
  useEffect(() => {
    if (wasOpen.current && tool !== "summon") cancelSummonCast();
    wasOpen.current = tool === "summon";
  }, [tool]);
}
