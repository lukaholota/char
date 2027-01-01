"use client";

import { LocateFixed } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useStore } from "zustand";
import { cn } from "@/lib/utils";
import { listLiveThings } from "@/rules/world3d/combat/live-builds";
import { WEATHERS, type WorldWeather } from "@/rules/world3d/nodes";
import { Segmented, ToolPanel } from "../../MapToolbar";
import { WEATHER_NAMES } from "../editor/editor-names";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { listLightPlaces } from "./light-places";
import { buildReturn, createQuickEdit, listGroupRows, type QuickEdit } from "./quick-edit";
import { UndoRow } from "./UndoRow";

const FOUND_LIGHT_METERS = 10;
const HOURS = [{ value: "6.75", label: "Світанок" }, { value: "9", label: "Ранок" }, { value: "13", label: "День" }, { value: "18.5", label: "Вечір" }, { value: "23", label: "Ніч" }];
const formatHour = (hour: number) => `${Math.floor(hour)}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;
const countHoursBetween = (from: number, to: number) => Math.min(Math.abs(from - to), 24 - Math.abs(from - to));
const findNearestHour = (hour: number) => HOURS.reduce((best, option) => (countHoursBetween(Number(option.value), hour) < countHoursBetween(Number(best.value), hour) ? option : best)).value;

const ROW_BUTTON = "h-11 rounded-xl px-2 text-sm text-slate-300 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300";

type Props = { session: WorldSession; hud: WorldHudStore; onClose(): void };

/// Те, що на сцені вже є: майстер вмикає, ховає й прибирає, не йдучи в редактор і не забираючи хід.
export function ScenePanel({ session, hud, onClose }: Props) {
  const edit = useMemo(() => createQuickEdit({ hands: session.hands, hud }), [session, hud]);
  return (
    <ToolPanel title="Сцена" onClose={onClose}>
      <WorldRows session={session} hud={hud} edit={edit} />
      <UndoRow hud={hud} edit={edit} />
    </ToolPanel>
  );
}

function WorldRows({ session, hud, edit }: { session: WorldSession; hud: WorldHudStore; edit: QuickEdit }) {
  const nodes = useStore(hud, (state) => state.nodes);
  const runtime = useStore(hud, (state) => state.runtime);
  const live = useMemo(() => listLiveThings(nodes), [nodes]);
  const { settings } = session.sync.document;
  const places = useMemo(() => listLightPlaces(nodes, runtime, settings.levels), [nodes, runtime, settings.levels]);
  const groups = listGroupRows(nodes, session.sync.snapshot.hiddenGroups ?? [], live);
  return (
    <>
      {settings.isUnderground ? null : (
        <>
          <HourPicker worldHour={settings.hour} chosenHour={runtime.hour} edit={edit} />
          <WeatherPicker worldWeather={settings.weather} chosenWeather={runtime.weather} edit={edit} />
        </>
      )}
      {places.map(({ place, lights }) => (
        <Rows key={place} title={`Світло · ${place}`}>
          {lights.map(({ nodeId, name, level, at, isOn }) => {
            const turn = (next: "on" | "off") => ({ kind: "light" as const, nodeId, state: next });
            const title = `${name}, ${place}`;
            return (
              <Row key={nodeId} name={name} note={[level, isOn ? null : "не горить"].filter(Boolean).join(" · ")} action={isOn ? "Загасити" : "Запалити"} label={`${isOn ? "Загасити" : "Запалити"} «${title}»`}
                onFind={() => session.navigator.lookAt(at, { distance: FOUND_LIGHT_METERS })}
                onClick={() => void edit.change(turn(isOn ? "off" : "on"), { text: `${isOn ? "Загашено" : "Запалено"}: ${title}`, order: turn(isOn ? "on" : "off") })} />
            );
          })}
        </Rows>
      ))}
      <Rows title="Групи обʼєктів">
        {groups.map(({ group, count, isHidden }) => {
          const name = group ?? "Без групи";
          const order = (next: boolean) => ({ kind: "group-hide" as const, group, isHidden: next });
          return (
            <Row key={`${isHidden}:${group}`} name={name} note={isHidden ? "сховано від усіх" : `обʼєктів: ${count}`} action={isHidden ? "Показати" : "Сховати"} label={`${isHidden ? "Показати" : "Сховати"} групу «${name}»`}
              onClick={() => void edit.change(order(!isHidden), group === null ? null : { text: `${isHidden ? "Показано" : "Сховано"}: ${name}`, order: order(isHidden) })} />
          );
        })}
      </Rows>
      <Rows title="Поставлено під час гри">
        {live.map((thing) => (
          <Row key={thing.liveId} name={thing.name} action="Прибрати" label={`Прибрати «${thing.name}»`}
            onClick={() => void edit.change({ kind: "live-remove", liveId: thing.liveId }, { text: `Прибрано: ${thing.name}`, order: buildReturn(thing) })} />
        ))}
      </Rows>
      {live.length || places.length || groups.length ? null : <p className="text-sm text-slate-400">Світильників і груп обʼєктів на цій сцені немає.</p>}
    </>
  );
}

/// Година за столом: світ у редакторі не міняється, а зір гравців рахується вже за нею.
function HourPicker({ worldHour, chosenHour, edit }: { worldHour: number; chosenHour: number | undefined; edit: QuickEdit }) {
  const choose = (hour: number | null) => void edit.change({ kind: "hour", hour }, { text: hour === null ? "Повернуто час світу" : `Час доби: ${formatHour(hour)}`, order: { kind: "hour", hour: chosenHour ?? null } });
  return (
    <section aria-label="Час доби">
      <h3 className="text-sm text-slate-400">Час доби · <span className="tabular-nums">{formatHour(chosenHour ?? worldHour)}</span></h3>
      <Segmented isTwoRows label="Час доби" value={findNearestHour(chosenHour ?? worldHour)} options={HOURS} onChange={(hour) => choose(Number(hour))} />
      {chosenHour === undefined ? null : <button type="button" onClick={() => choose(null)} className={cn(ROW_BUTTON, "w-full")}>Як у світі ({formatHour(worldHour)})</button>}
    </section>
  );
}

function WeatherPicker({ worldWeather, chosenWeather, edit }: { worldWeather: WorldWeather; chosenWeather: WorldWeather | undefined; edit: QuickEdit }) {
  const choose = (weather: WorldWeather | null) => void edit.change({ kind: "weather", weather }, { text: weather === null ? "Повернуто погоду світу" : `Погода: ${WEATHER_NAMES[weather]}`, order: { kind: "weather", weather: chosenWeather ?? null } });
  return (
    <section aria-label="Погода">
      <h3 className="text-sm text-slate-400">Погода</h3>
      <Segmented isTwoRows label="Погода" value={chosenWeather ?? worldWeather} options={WEATHERS.map((value) => ({ value, label: WEATHER_NAMES[value] }))} onChange={choose} />
      {chosenWeather === undefined ? null : <button type="button" onClick={() => choose(null)} className={cn(ROW_BUTTON, "w-full")}>Як у світі ({WEATHER_NAMES[worldWeather]})</button>}
    </section>
  );
}

function Rows({ title, children }: { title: string; children: ReactNode[] }) {
  return children.length ? (
    <section aria-label={title}>
      <h3 className="text-sm text-slate-400">{title}</h3>
      <ul>{children}</ul>
    </section>
  ) : null;
}

function Row({ name, note, action, label, onClick, onFind }: { name: string; note?: string | null; action: string; label: string; onClick(): void; onFind?: () => void }) {
  const text = <>{name}{note ? <span className="block text-xs text-slate-400">{note}</span> : null}</>;
  return (
    <li className="flex min-h-11 items-center gap-2 text-sm">
      {onFind ? (
        <button type="button" title="Показати на сцені" onClick={onFind} className={cn(ROW_BUTTON, "flex min-w-0 flex-1 items-center gap-2 text-left text-slate-200")}>
          <LocateFixed className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{text}</span>
        </button>
      ) : <span className="min-w-0 flex-1 truncate text-slate-200">{text}</span>}
      <button type="button" aria-label={label} onClick={onClick} className={cn(ROW_BUTTON, "shrink-0")}>{action}</button>
    </li>
  );
}
