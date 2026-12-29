"use client";

import { Fragment, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Dices, EyeOff, Lock } from "lucide-react";
import { formatModifier } from "@/lib/logic/utils";
import { cn } from "@/lib/utils";
import { pickD20Value } from "@/rules/dice-roll";
import { CRITICAL_DAMAGE_LABELS, findNaturalD20, hasRollResult, ROLL_MOODS, type GameRoll, type RollMood } from "@/rules/game-roll";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionMemberView } from "@/server/db/game-sessions";
import { describeDamageByType } from "@/lib/components/dice/roll-contexts";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { findRollAuthor } from "./find-roll-author";
import { GameAvatar } from "./GameAvatar";
import { GameRollDamageReviewLine } from "./GameRollDamageReviewLine";
import { GameRollCancelButton, GameRollCancelConfirm } from "./GameRollCancel";
import { GameRollHeroTargetLine } from "./GameRollHeroTargetLine";
import { GameRollSavesList } from "./GameRollSavesList";
import { GameRollTargetLine } from "./GameRollTargetLine";

const LATE_AFTER_MS = 30_000;
const TIME_FORMAT = new Intl.DateTimeFormat("uk-UA", { hour: "2-digit", minute: "2-digit" });

export function GameRollEntry({ event, isMine, isNew, canCancel = false }: { event: GameRollEventView; isMine: boolean; isNew: boolean; canCancel?: boolean }) {
  const natural = event.roll && !event.isCancelled ? findNaturalD20(event.roll) : null;
  const author = useGameSessionLiveStore(useShallow((state) => findRollAuthor(event, state.view?.creatures)));
  const [isAskingCancel, setIsAskingCancel] = useState(false);
  return (
    <li className={cn("rounded-xl border px-3 py-2", isNew && "game-entry-in", natural === "NAT_20" ? "border-emerald-400/40 bg-emerald-500/10" : natural === "NAT_1" ? "border-rose-400/40 bg-rose-500/10" : "border-white/10 bg-slate-900/50")}>
      <div className="flex items-start gap-3">
        <GameAvatar src={author.avatarUrl} name={author.name} className="mt-0.5 h-9 w-9 text-base" />
        <div className={cn("min-w-0 flex-1", event.isCancelled && "opacity-60")}>
          <EntryAuthor event={event} name={author.name} isMine={isMine} />
          <div className={cn("break-words text-sm text-slate-100", event.source === "MESSAGE" ? "whitespace-pre-line" : "font-semibold", event.isCancelled && "line-through")}>
            {event.roll?.mood ? <RollMoodMark mood={event.roll.mood} /> : null}
            {event.label}
          </div>
          {event.restoredHeroes?.length ? <p className="mt-0.5 text-xs text-slate-300 tabular-nums">Хіти повернуто: {event.restoredHeroes.map((hero) => `${hero.name} ${hero.kind === "heal" ? "+" : "−"}${hero.amount}`).join(" · ")}</p> : null}
          {event.roll?.groups.length ? <RollDetails roll={event.roll} /> : null}
          {event.damageReview ? <GameRollDamageReviewLine event={event} /> : null}
          {event.target && !event.damageReview ? <GameRollTargetLine target={event.target} seq={event.seq} /> : null}
          {event.saves ? <GameRollSavesList saves={event.saves} hasDamage={!!event.roll && hasRollResult(event.roll)} seq={event.seq} /> : null}
          {event.heroTarget && !event.damageReview ? <GameRollHeroTargetLine target={event.heroTarget} roll={event.roll} total={event.total} seq={event.seq} /> : null}
        </div>
        <div className="flex shrink-0 flex-col items-end">
          {event.source === "MESSAGE" || (event.roll && !hasRollResult(event.roll)) ? null : <div className={cn("text-2xl font-bold tabular-nums text-slate-50", event.isCancelled && "text-slate-400 line-through")} aria-label={event.total === null ? "Результат прихований" : `Разом ${event.total}`}>{event.total ?? "?"}</div>}
          {natural ? <div className={cn("text-xs font-semibold", natural === "NAT_20" ? "text-emerald-200" : "text-rose-200")}>{natural === "NAT_20" ? "Природна 20" : "Природна 1"}</div> : null}
          {event.roll?.check && !event.isCancelled ? <CheckMark check={event.roll.check} /> : null}
          {canCancel && !event.isCancelled ? <GameRollCancelButton isAsking={isAskingCancel} onAsk={() => setIsAskingCancel((isAsking) => !isAsking)} /> : null}
        </div>
      </div>
      {isAskingCancel && canCancel && !event.isCancelled ? <GameRollCancelConfirm seq={event.seq} isSlotSpent={event.roll?.isSlotSpent === true} onClose={() => setIsAskingCancel(false)} /> : null}
    </li>
  );
}

export function GameRollingEntry({ member }: { member: GameSessionMemberView }) {
  return (
    <li className="game-entry-in flex items-center gap-3 rounded-xl border border-dashed border-white/15 bg-slate-900/30 px-3 py-2">
      <GameAvatar src={member.avatarUrl} name={member.persName ?? member.name} className="h-9 w-9 text-base" />
      <div className="min-w-0 flex-1 truncate text-sm text-slate-300">
        <span className="font-semibold text-slate-100">{member.persName ?? member.name}</span> кидає…
      </div>
      <Dices className="game-die-tumble h-7 w-7 shrink-0 text-arcane-200" aria-hidden />
    </li>
  );
}

function EntryAuthor({ event, name, isMine }: { event: GameRollEventView; name: string; isMine: boolean }) {
  const isLate = Date.parse(event.createdAt) - Date.parse(event.rolledAt) > LATE_AFTER_MS;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
      <span className="font-semibold text-slate-200">{name}</span>
      {name !== event.authorName ? <span>{isMine ? "ви" : event.authorName}</span> : null}
      <time dateTime={event.rolledAt}>{TIME_FORMAT.format(new Date(event.rolledAt))}</time>
      {isLate ? <span title="Кидок дійшов пізніше — не було звʼязку">надіслано пізніше</span> : null}
      <VisibilityMark visibility={event.visibility} />
      {event.isCancelled ? <span className="rounded-md border border-white/10 px-1.5 text-slate-300">скасовано майстром</span> : null}
    </div>
  );
}

const VISIBILITY_MARKS = {
  GM: { Icon: EyeOff, text: "Майстру" },
  SECRET: { Icon: Lock, text: "Лише майстру" },
  SELF: { Icon: Lock, text: "Лише мені" },
} as const;

function VisibilityMark({ visibility }: { visibility: GameRollEventView["visibility"] }) {
  if (visibility === "PUBLIC") return null;
  const { Icon, text } = VISIBILITY_MARKS[visibility];
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-white/10 px-1.5 text-slate-300">
      <Icon className="h-3 w-3" aria-hidden />
      {text}
    </span>
  );
}

function RollMoodMark({ mood }: { mood: RollMood }) {
  const { emoji, label } = ROLL_MOODS[mood];
  return (
    <span role="img" aria-label={`Кидає: ${label.toLowerCase()}`} title={label} className="mr-1.5 text-lg leading-none">
      {emoji}
    </span>
  );
}

function RollDetails({ roll }: { roll: GameRoll }) {
  const kept = roll.d20Mode ? pickD20Value(roll.groups[0].values, roll.d20Mode) : null;
  const typed = roll.d20Mode ? null : describeDamageByType(roll);
  return (
    <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs text-slate-300 tabular-nums">
      {roll.groups.map((group, index) => (
        <span key={index}>
          {group.values.length}к{group.sides}: <DiceValues values={group.values} kept={kept} />
        </span>
      ))}
      {roll.d20Mode && roll.d20Mode !== "NORMAL" ? (
        <span className={roll.d20Mode === "ADVANTAGE" ? "text-emerald-300" : "text-rose-300"}>
          {roll.d20Mode === "ADVANTAGE" ? "перевага" : "перешкода"}
          {roll.modeSources.length ? ` (${roll.modeSources.join(", ")})` : ""}
        </span>
      ) : null}
      {roll.extra.map((die, index) => (
        <span key={index}>
          {die.sign > 0 ? "+" : "−"}к{die.sides} {die.label}: {die.value}
        </span>
      ))}
      {roll.bonus ? <span>{formatModifier(roll.bonus)}</span> : null}
      {roll.critical ? <span className="font-semibold text-emerald-300">{CRITICAL_DAMAGE_LABELS[roll.critical]}</span> : null}
      {typed ? <span className="basis-full text-slate-200">Шкода: {typed}</span> : null}
    </div>
  );
}

function DiceValues({ values, kept }: { values: number[]; kept: number | null }) {
  const keptIndex = kept === null || values.length < 2 ? -1 : values.indexOf(kept);
  return (
    <>
      {values.map((value, index) => (
        <Fragment key={index}>
          {index ? ", " : ""}
          {keptIndex !== -1 && index !== keptIndex ? (
            <span className="text-slate-400" title="Відкинуто">
              ({value})<span className="sr-only"> відкинуто</span>
            </span>
          ) : (
            <span>{value}</span>
          )}
        </Fragment>
      ))}
    </>
  );
}

function CheckMark({ check }: { check: { dc: number; isSuccess: boolean } }) {
  return <div className={cn("text-xs", check.isSuccess ? "text-emerald-300" : "text-rose-300")}>СК {check.dc} · {check.isSuccess ? "успіх" : "провал"}</div>;
}
