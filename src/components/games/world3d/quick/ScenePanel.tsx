"use client";

import { useMemo, type ReactNode } from "react";
import { useStore } from "zustand";
import { cn } from "@/lib/utils";
import { listLiveThings } from "@/rules/world3d/combat/live-builds";
import { listWorldThings } from "@/rules/world3d/things";
import { ToolPanel } from "../../MapToolbar";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { buildReturn, createQuickEdit, listGroupRows, type QuickEdit } from "./quick-edit";
import { UndoRow } from "./UndoRow";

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
  const lights = useMemo(() => listWorldThings(nodes, runtime).filter(({ kind }) => kind === "light"), [nodes, runtime]);
  const groups = listGroupRows(nodes, session.sync.snapshot.hiddenGroups ?? [], live);
  return (
    <>
      <Rows title="Світло">
        {lights.map(({ key, nodeId, name, state }) => {
          const isOn = state === "on";
          const turn = (next: "on" | "off") => ({ kind: "light" as const, nodeId, state: next });
          return (
            <Row key={key} name={name} note={isOn ? null : "не горить"} action={isOn ? "Загасити" : "Запалити"} label={`${isOn ? "Загасити" : "Запалити"} «${name}»`}
              onClick={() => void edit.change(turn(isOn ? "off" : "on"), { text: `${isOn ? "Загашено" : "Запалено"}: ${name}`, order: turn(isOn ? "on" : "off") })} />
          );
        })}
      </Rows>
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
      {live.length || lights.length || groups.length ? null : <p className="text-sm text-slate-400">Світильників і груп обʼєктів на цій сцені немає.</p>}
    </>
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

function Row({ name, note, action, label, onClick }: { name: string; note?: string | null; action: string; label: string; onClick(): void }) {
  return (
    <li className="flex min-h-11 items-center gap-2 text-sm">
      <span className="min-w-0 flex-1 truncate text-slate-200">{name}{note ? <span className="block text-xs text-slate-400">{note}</span> : null}</span>
      <button type="button" aria-label={label} onClick={onClick} className={cn("h-11 shrink-0 rounded-xl px-2 text-sm text-slate-300 hover:bg-white/10 hover:text-white", "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300")}>{action}</button>
    </li>
  );
}
