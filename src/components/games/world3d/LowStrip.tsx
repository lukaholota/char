import { useRef, useState, type ReactNode } from "react";
import { ChevronUp, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cancelMapTargeting, confirmBlessing, confirmMapTargets, findTargetName, type MapTargeting } from "@/lib/components/game/map-targeting";
import { cn } from "@/lib/utils";
import type { GameSessionView } from "@/server/db/game-sessions";
import { canConfirmPicks, isBlessing, PickedTargets, useRollOnEnter } from "../MapTargeting";
import { ESCAPE_KEYS, useMapKey } from "../use-map-key";
import type { TargetCard } from "./session/world-hud-store";

export type StripNote = { text: string; tone: string };
type StripProps = { title: string; headline: string; note?: StripNote | null; details?: ReactNode; closeLabel?: string; onClose: () => void; children: ReactNode };

/// Смуга внизу замість панелі: і герой, і ціль лишаються на видноті. Один рядок до 64 px (довга підказка переноситься раз), а у вузькій колонці кнопки під текстом; на малому телефоні рядки стиснуто, щоб світ лишався видимим.
export function LowStrip({ title, headline, note, details, closeLabel = "Закрити інструмент", onClose, children }: StripProps) {
  const [isUnfolded, setIsUnfolded] = useState(false);
  /// Розкриті подробиці самі повторюють підказку, тож у рядку її вже не показуємо.
  const isOpen = isUnfolded && Boolean(details);
  const stripRef = useRef<HTMLElement>(null);
  useMapKey(ESCAPE_KEYS, onClose, stripRef);
  const lines = (
    <>
      <span className="block truncate text-slate-100">{headline}</span>
      {note && !isOpen ? <span className={cn("line-clamp-2", note.tone)}>{note.text}</span> : null}
    </>
  );
  const place = cn("relative min-h-11 min-w-0 flex-1 basis-[calc(100%-3.25rem)] px-1 text-left text-sm [@container(min-width:30rem)]:basis-0 [@media(max-height:40rem)_and_(max-width:30rem)]:min-h-9 [@media(max-height:40rem)_and_(max-width:30rem)]:leading-[1.125rem]", children && "[@media(max-height:40rem)_and_(max-width:30rem)]:basis-full");
  /// Рядок тексту там 36 px, тож дотик ловить і смужка над ним.
  const reach = "[@media(max-height:40rem)_and_(max-width:30rem)]:before:absolute [@media(max-height:40rem)_and_(max-width:30rem)]:before:inset-x-0 [@media(max-height:40rem)_and_(max-width:30rem)]:before:-top-2 [@media(max-height:40rem)_and_(max-width:30rem)]:before:bottom-0";
  return (
    <section ref={stripRef} aria-label={title} data-map-tool-panel className="flex min-h-0 flex-col rounded-2xl bg-slate-950/90 [container-type:inline-size] shadow-xl shadow-black/50 ring-1 ring-white/10">
      {isOpen ? <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-3 pb-0">{details}</div> : null}
      <p role="status" className="sr-only">{[headline, note?.text].filter(Boolean).join(". ")}</p>
      <div className="flex shrink-0 flex-wrap items-center gap-2 p-2 [@media(max-height:40rem)_and_(max-width:30rem)]:gap-y-0 [@media(max-height:40rem)_and_(max-width:30rem)]:p-1">
        {details ? <button type="button" aria-expanded={isOpen} onClick={() => setIsUnfolded(!isOpen)} className={cn(place, reach, "flex items-center gap-2 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-arcane-300")}><span className="min-w-0 flex-1">{lines}</span><ChevronUp className={cn("h-4 w-4 shrink-0 text-slate-400", isOpen && "rotate-180")} aria-hidden /></button> : <div aria-hidden className={cn(place, "flex flex-col justify-center")}>{lines}</div>}
        <div className="order-last flex w-full gap-2 empty:hidden [&>button]:grow [@container(min-width:30rem)]:order-none [@container(min-width:30rem)]:w-auto [@media(max-height:40rem)_and_(max-width:30rem)]:order-none [@media(max-height:40rem)_and_(max-width:30rem)]:w-auto [@media(max-height:40rem)_and_(max-width:30rem)]:flex-1">{children}</div>
        <button type="button" onClick={onClose} aria-label={closeLabel} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-slate-100"><X className="h-4 w-4" aria-hidden /></button>
      </div>
    </section>
  );
}

type LowTargetingProps = { view: GameSessionView; targeting: MapTargeting; card: TargetCard | null; notes: ReactNode };

export function LowTargeting({ view, targeting, card, notes }: LowTargetingProps) {
  const { picks, maxPicks } = targeting;
  const isBless = isBlessing(targeting);
  const isFriendly = isBless || targeting.isHeal;
  const title = isBless ? targeting.blessing.title : targeting.roll.title;
  const left = maxPicks - picks.length;
  const canRoll = !isBless && canConfirmPicks(targeting);
  const isCast = !isBless && targeting.cast !== undefined;
  useRollOnEnter(canRoll, view);
  const names = [...new Set(picks.map((pick) => findTargetName(view, pick)))].join(", ");
  const task = maxPicks > 1 ? `Обрано ${picks.length} з ${maxPicks}` : `Торкніться ${isFriendly ? "героя" : "цілі"}`;
  const isCardOfPick = card !== null && maxPicks === 1 && (!picks.length || card.name === names);
  const headline = isCardOfPick ? [card.name, ...card.facts].join(" · ") : !picks.length ? `${title} · ${task}` : maxPicks > 1 ? `${task}: ${names}` : names;
  const summary = card && summarizeTarget(isCardOfPick ? { ...card, facts: [] } : card);
  const note = summary && !isCardOfPick ? { ...summary, text: `${card?.name}: ${summary.text}` } : summary;
  const details = picks.length || card ? (
    <>
      {notes}
      <div className="[&_li]:shrink-0 [&_ul]:flex-nowrap [&_ul]:overflow-x-auto [&_ul]:overscroll-contain"><PickedTargets view={view} picks={picks} tone={isFriendly ? "friendly" : "hostile"} removeLabel={(name) => `Прибрати «${name}»`} /></div>
    </>
  ) : null;
  return (
    <LowStrip title={title} headline={headline} note={note} details={details} onClose={cancelMapTargeting}>
      {isBless ? (
        <Button type="button" disabled={!picks.length} onClick={() => void confirmBlessing(view)} className="h-11 shrink-0 gap-2 px-3"><Sparkles className="h-4 w-4" aria-hidden />Благословити</Button>
      ) : (
        <>
          <Button type="button" variant="outline" onClick={() => confirmMapTargets(view, [])} className="h-11 shrink-0 px-3">Без цілі</Button>
          <Button type="button" disabled={!canRoll} onClick={() => confirmMapTargets(view)} aria-keyshortcuts="Enter" className="h-11 shrink-0 px-4">{isCast ? "Накласти" : canRoll || !picks.length ? "Кинути" : `Ще ${left}`}</Button>
        </>
      )}
    </LowStrip>
  );
}

/// Укриття першим: у вузькій смузі кінець підказки обрізається, а ступінь укриття й КБ має бути видно завжди.
function summarizeTarget({ facts, cover, advantages, disadvantages, warnings }: TargetCard): StripNote | null {
  const parts = [
    ...(cover ? [cover] : []),
    ...warnings,
    ...(disadvantages.length ? [`Перешкода: ${disadvantages.join("; ")}`] : []),
    ...(advantages.length ? [`Перевага: ${advantages.join("; ")}`] : []),
    ...facts,
  ];
  if (!parts.length) return null;
  return { text: parts.join(" · "), tone: warnings.length ? "text-gold-200" : disadvantages.length ? "text-rose-200" : advantages.length ? "text-emerald-200" : "text-slate-300" };
}
