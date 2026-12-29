"use client";

import { CircleCheck, Loader2, Route, RouteOff, UserRoundX } from "lucide-react";
import { useEffect, useState } from "react";
import { planActorPlaces } from "@/rules/world3d/edit/actor-places";
import { stepRouteChanges, type RouteChange, type RouteHero } from "@/rules/world3d/edit/route-changes";
import { finishStepsWithRests } from "@/rules/world3d/movement/steps";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { WorldDocument, WorldLevel, WorldNode } from "@/rules/world3d/nodes";
import { nameNode } from "../editor-names";
import type { WorldEditor } from "../world-editor";
import { PanelPart } from "./fields";
import { useEditor } from "./use-editor";

const SLICE_MS = 8;
const REST_MS = 16;
const WORK_LIMIT_MS = 10_000;
const LOOK_DISTANCE = 9;
const ROWS_SHOWN = 8;
type Search = { rows: RouteChange[]; state: "working" | "done" | "cut" };

export function RouteChanges({ published, draft }: { published: WorldDocument; draft: WorldDocument }) {
  const editor = useEditor();
  const { rows, state } = useRouteChanges(editor, published, draft);
  const [isWhole, setIsWhole] = useState(false);
  const show = ({ at }: RouteChange) => {
    editor.session.navigator.lookAt(at, { distance: LOOK_DISTANCE });
    editor.wake();
  };
  return (
    <PanelPart title="Шляхи">
      {rows.length ? (
        <ul className="space-y-0.5 text-sm text-slate-200">
          {rows.slice(0, isWhole ? undefined : ROWS_SHOWN).map((row, index) => {
            const Icon = row.kind === "stranded" ? UserRoundX : row.kind === "lost" ? RouteOff : Route;
            return (
              <li key={index}>
                <button type="button" onClick={() => show(row)} className="flex min-h-11 w-full items-start gap-2 rounded-xl px-2 py-2.5 text-left hover:bg-white/10">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${row.kind === "gained" ? "text-slate-400" : "text-gold-200"}`} aria-hidden />
                  <span className="min-w-0">{describeRouteChange(row, editor, draft)}</span>
                </button>
              </li>
            );
          })}
          {!isWhole && rows.length > ROWS_SHOWN ? <li><button type="button" onClick={() => setIsWhole(true)} className="min-h-11 w-full rounded-xl px-2 text-left text-slate-300 hover:bg-white/10">Показати ще {rows.length - ROWS_SHOWN}</button></li> : null}
        </ul>
      ) : null}
      <div role="status" className="text-sm text-slate-400">
        {state === "working" ? <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 shrink-0 motion-safe:animate-spin" aria-hidden />Перевіряємо шляхи…</p>
          : state === "cut" ? <p>Світ завеликий, щоб перевірити всі шляхи. Решту пройдіть самі: угорі є «Як гравець».</p>
            : rows.length ? null : <p className="flex items-center gap-2"><CircleCheck className="h-4 w-4 shrink-0" aria-hidden />Усі шляхи лишаються.</p>}
      </div>
    </PanelPart>
  );
}

/// Панель уже на екрані, а шляхи рахуються короткими шматками між кадрами.
function useRouteChanges(editor: WorldEditor, published: WorldDocument, draft: WorldDocument): Search {
  const [search, setSearch] = useState<Search>({ rows: [], state: "working" });
  useEffect(() => {
    const found: RouteChange[] = [];
    let [slices, isCut, isStopped] = [0, false, false];
    setSearch({ rows: [], state: "working" });
    const waitTurn = () => new Promise((resolve) => setTimeout(resolve, REST_MS));
    const rest = async () => {
      slices += 1;
      isCut = slices * SLICE_MS >= WORK_LIMIT_MS;
      if (isCut || isStopped) return void steps.return();
      setSearch((shown) => (shown.rows.length === found.length ? shown : { rows: [...found], state: "working" }));
      await waitTurn();
    };
    const steps = stepRouteChanges(published, draft, listHeroes(editor, draft), (change) => found.push(change));
    void waitTurn().then(() => finishStepsWithRests(steps, rest, SLICE_MS)).then(() => { if (!isStopped) setSearch({ rows: found, state: isCut ? "cut" : "done" }); });
    return () => { isStopped = true; };
  }, [editor, published, draft]);
  return search;
}

function listHeroes({ session }: WorldEditor, draft: WorldDocument): RouteHero[] {
  const heroes = session.sync.snapshot.actors.filter(({ isFoe, mode }) => !isFoe && mode !== "fly");
  const { places } = planActorPlaces(buildWorldSpace(draft.nodes, session.sync.snapshot.runtime), heroes.map(({ key, at, size, mode }) => ({ id: key, name: "", at, size, mode })));
  return heroes.map(({ key, at, size }) => ({ id: key, size, atBefore: at, atAfter: places.get(key)?.at ?? null }));
}

function describeRouteChange(change: RouteChange, editor: WorldEditor, { settings }: WorldDocument): string {
  if (change.kind === "stranded") return `«${editor.session.crew.find(change.heroId)?.person.name ?? "Герой"}» опиниться без проходу`;
  const { node, opening, target, kind } = change;
  if (target === "place") {
    const name = `«${namePlace(node, settings.levels)}»`;
    return kind === "lost" ? `Шлях від входу до ${name} зникне` : `Зʼявиться шлях від входу до ${name}`;
  }
  const name = opening ? (opening === "door" ? "Двері" : "Арка") : nameNode(node);
  const passage = `«${node.group ? `${name}, ${node.group}` : name}»`;
  return kind === "lost" ? `Прохід ${passage} зникне` : `Зʼявиться новий прохід: ${passage}`;
}

function namePlace(node: WorldNode, levels: readonly WorldLevel[]): string {
  const level = node.kind === "slab" ? levels.find(({ id }) => id === node.level)?.name : undefined;
  if (!level) return nameNode(node);
  return node.group ? `${level}, ${node.group}` : level;
}
