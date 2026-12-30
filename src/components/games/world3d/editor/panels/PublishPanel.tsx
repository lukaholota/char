"use client";

import { CircleAlert, CircleCheck, Loader2, TriangleAlert, Upload, UserRoundX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { cn } from "@/lib/utils";
import type { GameSessionView } from "@/server/db/game-sessions";
import { describeHomeless, planActorPlaces, type SettlingActor } from "@/rules/world3d/edit/actor-places";
import { compareWorlds, countChanges } from "@/rules/world3d/edit/compare-worlds";
import { inspectWorld, type WorldProblem } from "@/rules/world3d/inspect";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { countWords } from "../editor-names";
import type { WorldEditor } from "../world-editor";
import { ChangeList } from "./ChangeList";
import { PanelButton, PanelPart } from "./fields";
import { RouteChanges } from "./RouteChanges";
import { StoredVersions } from "./StoredVersions";
import { useEditor, useEditorState } from "./use-editor";

const ACTOR_DISTANCE = 9;
const REFUSALS = {
  conflict: "Спершу розвʼяжіть розбіжності чернетки.", offline: "Немає звʼязку з сервером. Чернетка ціла — спробуйте ще раз.", stale: "Чернетка щойно змінилася. Перегляньте її й опублікуйте знову.",
  problems: "Світ не опубліковано: спершу виправте помилки нижче.", forbidden: "Публікувати цю сцену може лише її майстер.",
} as const;

/// Помилки й фігури рахує те саме правило, що й сервер.
function inspectDraft({ session, document }: WorldEditor): { problems: WorldProblem[]; blocked: SettlingActor[] } {
  const { actors, runtime } = session.sync.snapshot;
  const people = actors.map(({ key, at, size, mode }): SettlingActor => ({ id: key, name: session.crew.find(key)?.person.name ?? "Істота", at, size, mode }));
  /// Вигляд майстра ховає дахи, а перевіряється вся чернетка
  const space = buildWorldSpace(document.nodes, runtime);
  const { blocked, homeless } = planActorPlaces(space, people);
  return { problems: [...inspectWorld(document, [], runtime, space), ...describeHomeless(homeless)], blocked };
}

export const countUnpublished = ({ session, store }: WorldEditor) => countChanges(compareWorlds(session.sync.document, store.getState().document));

const describePublished = ({ members, viewedSceneId }: GameSessionView) =>
  members.some(({ role, sceneId }) => role === "PLAYER" && sceneId === viewedSceneId)
    ? "Опубліковано. Гравці вже бачать новий світ."
    : "Опубліковано. Гравці ще не на цій сцені — покажіть її, коли будете готові.";

export function useUnpublishedCount(): number {
  const editor = useEditor();
  const document = useEditorState((state) => state.document);
  /// Кожна публікація приносить нових actors: без них значок лишався б зі старим числом.
  useStore(editor.session.context.hud, (state) => state.actors);
  const published = editor.session.sync.document;
  return useMemo(() => countChanges(compareWorlds(published, document)), [published, document]);
}

export function PublishPanel() {
  const editor = useEditor();
  const document = useEditorState((state) => state.document);
  const problems = useEditorState((state) => state.problems);
  const [isBusy, setIsBusy] = useState(false);
  const [blocked, setBlocked] = useState<SettlingActor[]>([]);
  const actors = useStore(editor.session.context.hud, (state) => state.actors);
  /// Кожне прочитання світу дає нових actors, тож панель сама бачить щойно опубліковане, хоч би хто це зробив.
  const published = editor.session.sync.document;
  const changes = useMemo(() => compareWorlds(published, document), [published, document]);
  useEffect(() => {
    const found = inspectDraft(editor);
    editor.store.setState({ problems: found.problems });
    setBlocked(found.blocked);
  }, [editor, document, actors]);
  const errors = problems?.filter(({ level }) => level === "error").length ?? 0;
  const count = changes.added.length + changes.changed.length + changes.removed.length;
  const selectShown = (nodes: readonly WorldNode[]) => {
    editor.select(editor.findNodes(nodes.map(({ id }) => id)).map(({ id }) => id));
    editor.store.setState({ panel: "publish" });
  };
  const publish = async () => {
    setIsBusy(true);
    const reply = await editor.sync.publish(blocked.length > 0);
    if (reply.ok) {
      await editor.session.sync.refresh();
      editor.notify(describePublished(editor.session.context.readView()));
    } else {
      if (reply.problems.length) editor.store.setState({ problems: reply.problems });
      editor.notify(REFUSALS[reply.reason], true);
    }
    setIsBusy(false);
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">Гравці бачать лише опубліковане. Чернетка зберігається сама й лишається вашою.</p>
      <PanelPart title="Що зміниться для гравців"><ChangeList changes={changes} sameText="Чернетка збігається з опублікованим світом." onShow={selectShown} /></PanelPart>
      {count ? <RouteChanges published={published} draft={document} /> : null}
      <ProblemList problems={problems ?? []} />
      {blocked.length ? <BlockedActors actors={blocked} /> : null}
      <StoredVersions />
      <div className="sticky -bottom-3 -mx-3 grid bg-slate-950 px-3 py-2"><PanelButton icon={isBusy ? Loader2 : Upload} tone="main" isDisabled={isBusy || errors > 0 || (!count && !changes.hasSettings)} onClick={() => void publish()}>{isBusy ? "Публікуємо…" : errors ? "Спершу виправте помилки" : blocked.length ? "Відсунути на найближче вільне місце й опублікувати" : "Опублікувати"}</PanelButton></div>
    </div>
  );
}

/// Кожне натискання веде до наступної фігури.
function BlockedActors({ actors }: { actors: readonly SettlingActor[] }) {
  const editor = useEditor();
  const next = useRef(0);
  const show = () => {
    editor.session.navigator.lookAt(actors[next.current % actors.length].at, { distance: ACTOR_DISTANCE });
    editor.wake();
    next.current += 1;
  };
  return (
    <button type="button" onClick={show} className="flex min-h-11 w-full items-start gap-2 rounded-xl px-2 py-2.5 text-left text-sm text-slate-200 hover:bg-white/10">
      <UserRoundX className="mt-0.5 h-4 w-4 shrink-0 text-gold-200" aria-hidden />
      <span className="min-w-0"><span className="block">Фігури на заваді: {actors.length}</span><span className="block text-slate-400">{actors.map(({ name }) => name).join(", ")}</span></span>
    </button>
  );
}

function ProblemList({ problems }: { problems: readonly WorldProblem[] }) {
  const editor = useEditor();
  const show = (nodeId: string) => {
    const nodes = editor.findNodes([nodeId]);
    if (editor.state.tool !== "select") editor.chooseTool("select");
    editor.select([nodeId]);
    editor.focusOn(nodes);
    editor.store.setState({ panel: "publish" });
  };
  const drawEntrance = () => {
    editor.chooseTool("zone");
    editor.setOptions("zone", { use: "entrance" });
  };
  if (!problems.length) return <p role="status" className="flex items-center gap-2 text-sm text-slate-300"><CircleCheck className="h-4 w-4 shrink-0" aria-hidden />Перевірку пройдено, помилок немає.</p>;
  return (
    <PanelPart title={countWords(problems.length, "зауваження", "зауваження", "зауважень")}>
      <ul className="space-y-0.5">
        {problems.map(({ level, text, nodeId, missing }, index) => {
          const Icon = level === "error" ? CircleAlert : TriangleAlert;
          return (
            <li key={`${nodeId ?? ""}-${index}`}>
              <button type="button" disabled={!nodeId && !missing} onClick={() => (nodeId ? show(nodeId) : drawEntrance())} className="flex min-h-11 w-full items-start gap-2 rounded-xl px-2 py-2.5 text-left text-sm text-slate-200 enabled:hover:bg-white/10">
                <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", level === "error" ? "text-rose-200" : "text-gold-200")} aria-label={level === "error" ? "Помилка" : "Попередження"} />
                <span className="min-w-0">{text}{missing ? <span className="block font-semibold text-gold-200">Позначити вхід</span> : null}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </PanelPart>
  );
}
