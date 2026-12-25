"use client";

import { useState } from "react";
import { ChevronDown, Eye, EyeOff, X } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { openRollOrRollQuietly } from "@/lib/components/game/quiet-attack-roll";
import { findZoneRoll } from "@/lib/components/game/zone-orders";
import { cn } from "@/lib/utils";
import { describeReminder, type ZoneReminder } from "@/rules/world3d/zone-reminders";
import { findZoneMove } from "@/rules/world3d/zone-move";
import { describeRemains, type ZoneView } from "@/rules/world3d/zones";
import type { GameSessionView } from "@/server/db/game-sessions";
import { listWorldPeople, type WorldPerson } from "./actors/people";
import type { WorldHudStore } from "./session/world-hud-store";
import type { WorldSession } from "./session/world-session";

type Props = { view: GameSessionView; session: WorldSession; hud: WorldHudStore };

/// Чинні зони закляття й нагадування про них. Шкоди світ сам не знімає: кидок лишається за людиною.
export function ZoneCards({ view, session, hud }: Props) {
  const { zones, reminders, aim } = useStore(hud);
  if (aim || !zones.length) return null;
  return (
    <>
      <Reminders view={view} hud={hud} reminders={reminders} />
      <ZoneList zones={zones} isMaster={view.myRole === "GM"} session={session} hud={hud} />
    </>
  );
}

function Reminders({ view, hud, reminders }: { view: GameSessionView; hud: WorldHudStore; reminders: readonly ZoneReminder[] }) {
  if (!reminders.length) return null;
  const people = listWorldPeople(view);
  const dismiss = (done: ZoneReminder) => hud.setState(({ reminders }) => ({ reminders: reminders.filter((reminder) => reminder !== done) }));
  return (
    <ul role="status" aria-label="Нагадування про зони" className="max-h-48 shrink-0 space-y-1 overflow-y-auto overscroll-contain rounded-xl bg-slate-950/90 px-3 py-2 text-sm ring-1 ring-gold-300/30">
      {reminders.map((reminder) => {
        const person = people.get(reminder.actorKey);
        return (
          <li key={`${reminder.zoneId}:${reminder.actorKey}`} className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 basis-40 text-gold-200">{describeReminder(reminder, person?.name ?? "Учасник")}</p>
            {person?.target && findZoneRoll(reminder.spell)
              ? <Button type="button" className="h-11" onClick={() => { rollZone(reminder, person); dismiss(reminder); }}>Кинути</Button>
              : <p className="basis-full text-slate-400">Кидок робить той, хто наклав: з листа чи статблока</p>}
            <Button type="button" variant="ghost" className="h-11 w-11 px-0" aria-label="Закрити нагадування" onClick={() => dismiss(reminder)}><X className="h-4 w-4" aria-hidden /></Button>
          </li>
        );
      })}
    </ul>
  );
}

/// Зона вже стоїть, тож кидок іде в одну ціль і не креслить її вдруге.
function rollZone({ spell }: ZoneReminder, { target }: WorldPerson) {
  const roll = findZoneRoll(spell);
  if (roll) openRollOrRollQuietly({ ...roll, worldCue: undefined, areaTargets: undefined, targetArea: undefined, rollTarget: target });
}

function ZoneList({ zones, isMaster, session, hud }: { zones: readonly ZoneView[]; isMaster: boolean; session: WorldSession; hud: WorldHudStore }) {
  const [isOpen, setIsOpen] = useState(false);
  const { isBusy } = useStore(hud);
  return (
    <section aria-label="Зони закляття" className="flex min-h-0 shrink-0 flex-col rounded-xl bg-slate-950/90 text-sm ring-1 ring-white/10">
      <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="flex min-h-11 items-center justify-between gap-2 px-3 text-slate-200 hover:text-slate-100">
        Зони: {zones.length}<ChevronDown className={cn("h-4 w-4", isOpen || "rotate-180")} aria-hidden />
      </button>
      {isOpen ? (
        <ul className="max-h-56 space-y-1 overflow-y-auto overscroll-contain px-3 pb-2">
          {zones.map((zone) => (
            <li key={zone.id} className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-32">
                <p className="text-slate-100">{zone.name}</p>
                <p className="text-slate-400">{[describeRemains(zone.remains), zone.isConcentration ? "концентрація" : null, zone.isHidden ? "бачать лише майстер і заклинач" : null].filter(Boolean).join(" · ")}</p>
              </div>
              {isMaster ? (
                <Button type="button" variant="outline" className="h-11 w-11 px-0" disabled={isBusy} aria-label={zone.isHidden ? `Показати гравцям: ${zone.name}` : `Сховати від гравців: ${zone.name}`} title={zone.isHidden ? "Показати гравцям" : "Сховати від гравців"} onClick={() => void session.hands.send({ kind: "zone-show", zoneId: zone.id, isShown: zone.isHidden })}>
                  {zone.isHidden ? <Eye className="h-4 w-4" aria-hidden /> : <EyeOff className="h-4 w-4" aria-hidden />}
                </Button>
              ) : null}
              {zone.canRemove && findZoneMove(zone) ? <Button type="button" variant="outline" className="h-11" disabled={isBusy} onClick={() => { session.hands.startZoneMove(zone, zones.filter(({ id }) => id !== zone.id)); session.wake(); }}>Пересунути</Button> : null}
              {zone.canRemove ? <Button type="button" variant="outline" className="h-11" disabled={isBusy} onClick={() => void session.hands.send({ kind: "zone-remove", zoneId: zone.id })}>Прибрати</Button> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
