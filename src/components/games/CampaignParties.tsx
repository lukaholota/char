"use client";

import { useState, useTransition } from "react";
import { ChevronRight, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { activateGamePartyAction, assignHeroToPartyAction, createGamePartyAction, deleteGamePartyAction, renameGamePartyAction } from "@/lib/actions/game-sessions";
import { askServer } from "@/lib/offline/ask-server";
import { cn } from "@/lib/utils";
import type { GamePartyView, GameSessionView, PartyHeroView } from "@/server/db/game-sessions";

const ALL_PARTIES = "all";

type PartyAction = () => Promise<{ ok: true } | { ok: false; error: string }>;

function usePartyAction() {
  const router = useModeRouter();
  const [isPending, startTransition] = useTransition();
  const run = (action: PartyAction, onDone?: () => void) =>
    startTransition(async () => {
      const result = await askServer(action());
      if (!result) return;
      if (!result.ok) return void toast.error(result.error);
      onDone?.();
      router.refresh();
    });
  return { run, isPending };
}

export function CampaignParties({ view }: { view: GameSessionView }) {
  const [editedParty, setEditedParty] = useState<GamePartyView | "new" | null>(null);
  const { run, isPending } = usePartyAction();
  const isInCombat = view.combat !== null;
  const hasParties = view.parties.length > 0;
  return (
    <div className="space-y-2 border-t border-white/10 pt-3">
      {hasParties ? (
        <div>
          <p className="text-sm font-semibold text-slate-200">Партії</p>
          <p className="text-sm text-slate-400">{isInCombat ? "Змінити партію можна після бою." : "На екрані лише герої партії, що грає зараз."}</p>
        </div>
      ) : null}
      {hasParties ? (
        <ul className="space-y-1">
          {view.parties.map((party) => (
            <li key={party.id} className={cn("flex items-center rounded border", party.isActive ? "border-arcane-400/50 bg-arcane-500/10" : "border-white/10")}>
              <button type="button" aria-pressed={party.isActive} disabled={isPending || isInCombat || party.isActive} onClick={() => run(() => activateGamePartyAction(view.id, party.id))} className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 px-3 py-2 text-left text-sm enabled:hover:bg-white/5">
                <span className="min-w-0 break-words text-slate-100">{party.name}</span>
                <span className="shrink-0 text-slate-400">{party.isActive ? "Грає зараз" : "Обрати"}</span>
              </button>
              <Button type="button" variant="ghost" onClick={() => setEditedParty(party)} aria-label={`Змінити партію «${party.name}»`} className="h-11 w-11 shrink-0 p-0 text-slate-300">
                <Pencil className="h-4 w-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <button type="button" disabled={isInCombat} onClick={() => setEditedParty("new")} className="flex min-h-11 w-full items-center justify-center gap-2 rounded border border-dashed border-arcane-400/40 px-3 text-sm text-arcane-100 hover:bg-arcane-500/10 disabled:opacity-50">
        <Plus className="h-4 w-4" aria-hidden />
        {hasParties ? "Нова партія" : "Поділити на партії"}
      </button>
      {hasParties && view.partyHeroes.length ? <PartyHeroes view={view} /> : null}
      <Dialog open={editedParty !== null} onOpenChange={(isOpen) => !isOpen && setEditedParty(null)}>
        <DialogContent aria-describedby={undefined}>
          {editedParty ? <PartyForm view={view} party={editedParty === "new" ? null : editedParty} onDone={() => setEditedParty(null)} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PartyForm({ view, party, onDone }: { view: GameSessionView; party: GamePartyView | null; onDone: () => void }) {
  const hasUnsortedPlayers = view.parties.length === 0 && view.members.some((member) => member.role === "PLAYER");
  const [name, setName] = useState(party?.name ?? `Партія ${view.parties.length + (hasUnsortedPlayers ? 2 : 1)}`);
  const { run, isPending } = usePartyAction();
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    run(() => (party ? renameGamePartyAction(view.id, party.id, name) : createGamePartyAction(view.id, name)), onDone);
  };
  const remove = async (removed: GamePartyView) => {
    const next = view.parties.find((other) => other.id !== removed.id && (other.isActive || removed.isActive));
    const isConfirmed = await askToConfirm({ title: `Видалити партію «${removed.name}»?`, description: next ? `Її гравці перейдуть у «${next.name}».` : "Гравці й герої лишаться в кампанії.", confirmLabel: "Видалити", isDestructive: true });
    if (isConfirmed) run(() => deleteGamePartyAction(view.id, removed.id), onDone);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogTitle>{party ? "Партія" : "Нова партія"}</DialogTitle>
      <div className="space-y-2">
        <label htmlFor="game-party-name" className="text-sm font-semibold text-slate-200">Назва партії</label>
        <Input id="game-party-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required className="h-12 text-base" />
      </div>
      {party || view.parties.length ? null : <p className="text-sm text-slate-300">Партії — це різні групи гравців на тих самих мапах: на екрані лише герої партії, що грає зараз.</p>}
      {party ? null : <p className="text-sm text-slate-300">Нова партія одразу стане активною, і ті, хто приєднається за запрошенням, потраплять у неї.{hasUnsortedPlayers ? " Теперішні гравці лишаться в «Партії 1»." : ""}</p>}
      <Button type="submit" disabled={isPending || !name.trim()} className="h-12 w-full text-base">{party ? "Зберегти" : "Створити"}</Button>
      {party ? (
        <Button type="button" variant="outline" disabled={isPending} onClick={() => remove(party)} className="h-12 w-full border-rose-400/30 text-base text-rose-200 hover:bg-rose-500/10 hover:text-rose-100">
          Видалити партію
        </Button>
      ) : null}
    </form>
  );
}

type NamedHero = PartyHeroView & { name: string };

function PartyHeroes({ view }: { view: GameSessionView }) {
  const heroes = view.partyHeroes.filter((hero): hero is NamedHero => hero.name !== null);
  const heroless = view.partyHeroes.filter((hero) => hero.name === null);
  return (
    <details className="group rounded border border-white/10">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 text-sm text-slate-200 [&::-webkit-details-marker]:hidden">
        Хто в якій партії · {heroes.length}
        <ChevronRight className="h-4 w-4 text-slate-400 group-open:rotate-90" aria-hidden />
      </summary>
      <div className="space-y-2 px-3 pb-3">
        <ul className="space-y-2">
          {heroes.map((hero) => <PartyHeroRow key={hero.heroId} view={view} hero={hero} />)}
        </ul>
        {heroless.length ? <p className="text-xs text-slate-400">Ще без персонажа: {heroless.map((hero) => hero.playerName).join(", ")}</p> : null}
      </div>
    </details>
  );
}

function PartyHeroRow({ view, hero }: { view: GameSessionView; hero: NamedHero }) {
  const { run, isPending } = usePartyAction();
  const assign = (value: string) => run(() => assignHeroToPartyAction(view.id, hero.heroId, value === ALL_PARTIES ? null : Number(value)));
  return (
    <li className="flex items-center gap-3">
      <span className="min-w-0 flex-1 text-sm">
        <span className="block truncate text-slate-100">{hero.name}</span>
        <span className="block truncate text-xs text-slate-400">{hero.playerName}</span>
      </span>
      <Select value={hero.partyId === null ? ALL_PARTIES : String(hero.partyId)} onValueChange={assign} disabled={isPending}>
        <SelectTrigger aria-label={`Партія: ${hero.name}`} className="h-11 w-40 shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {view.parties.map((party) => <SelectItem key={party.id} value={String(party.id)}>{party.name}</SelectItem>)}
          <SelectItem value={ALL_PARTIES}>У всіх партіях</SelectItem>
        </SelectContent>
      </Select>
    </li>
  );
}
