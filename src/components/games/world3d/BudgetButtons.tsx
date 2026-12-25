"use client";

import { Footprints, PersonStanding } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { listBudgetOffers } from "@/rules/world3d/combat/budget-offers";
import { FRESH_TURN, type BudgetChange } from "@/rules/world3d/turn";
import type { GameSessionView } from "@/server/db/game-sessions";
import { listWorldPeople } from "./actors/people";
import { toRef } from "./session/world-hands";
import type { WorldHudStore } from "./session/world-hud-store";
import type { WorldSession } from "./session/world-session";

const LOOKS = { stand: { label: "Підвестися", Icon: PersonStanding }, dash: { label: "Ривок", Icon: Footprints } };

type Props = { view: GameSessionView; actorKey: string; session: WorldSession; hud: WorldHudStore; offered?: readonly BudgetChange[] };

/// «Підвестися» й «Ривок» з ціною; коли не вийде — причина замість кнопки.
export function BudgetButtons({ view, actorKey, session, hud, offered = ["stand", "dash"] }: Props) {
  const { turn, actors, isBusy } = useStore(hud);
  const actor = actors.find(({ key }) => key === actorKey);
  const isMaster = view.myRole === "GM";
  const isInTurn = turn?.key === actorKey;
  if (!actor?.canMove || !actor.ability || view.isArchived || (view.combat && !isInTurn && !isMaster)) return null;
  const conditions = listWorldPeople(view).get(actorKey)?.conditions ?? [];
  const offers = listBudgetOffers({ budgetsMm: actor.ability.budgetsMm, spend: isInTurn ? turn : FRESH_TURN, conditions, isInTurn, isMaster });
  return offers.filter(({ change }) => offered.includes(change)).map(({ change, price, refusal }) => {
    const { label, Icon } = LOOKS[change];
    if (refusal) return <p key={change} className="basis-full text-sm text-gold-200">{refusal}</p>;
    return (
      <Button key={change} type="button" variant="outline" className="h-11 gap-2" disabled={isBusy} onClick={() => { void session.hands.send({ kind: "budget", actor: toRef(actorKey), change }); session.wake(); }}>
        <Icon className="h-4 w-4" aria-hidden />{label}{" "}{price ? <span className="tabular-nums text-slate-300">{price}</span> : null}
      </Button>
    );
  });
}
