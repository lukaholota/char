"use client";

import { CircleAlert, CircleCheck, History, Loader2, TriangleAlert, Upload, UserRoundX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { describeHomeless, planActorPlaces, type SettlingActor } from "@/rules/world3d/edit/actor-places";
import { isSameValue } from "@/rules/world3d/edit/document";
import { inspectWorld, type WorldProblem } from "@/rules/world3d/inspect";
import type { WorldDocument, WorldNode } from "@/rules/world3d/nodes";
import { countThings, countWords, nameNode } from "../editor-names";
import type { WorldEditor } from "../world-editor";
import { PanelButton, PanelPart } from "./fields";
import { useEditor, useEditorState } from "./use-editor";

export type WorldChanges = { added: WorldNode[]; changed: WorldNode[]; removed: WorldNode[]; hasSettings: boolean };
export function compareWorlds(published: WorldDocument, draft: WorldDocument): WorldChanges {
  const before = new Map(published.nodes.map((node) => [node.id, node])), after = new Set(draft.nodes.map(({ id }) => id));
  return {
    added: draft.nodes.filter(({ id }) => !before.has(id)), removed: published.nodes.filter(({ id }) => !after.has(id)),
    changed: draft.nodes.filter((node) => before.has(node.id) && !isSameValue(before.get(node.id), node)), hasSettings: !isSameValue(published.settings, draft.settings),
  };
}

const ACTOR_DISTANCE = 9;
const REFUSALS = {
  conflict: "Спершу розвʼяжіть розбіжності чернетки.", offline: "Немає звʼязку з сервером. Чернетка ціла — спробуйте ще раз.", stale: "Чернетка щойно змінилася. Перегляньте її й опублікуйте знову.",
  problems: "Світ не опубліковано: спершу виправте помилки нижче.", forbidden: "Публікувати цю сцену може лише її майстер.",
} as const;

/// Помилки й фігури рахує те саме правило, що й сервер.
function inspectDraft({ session, document }: WorldEditor): { problems: WorldProblem[]; blocked: SettlingActor[] } {
  const { actors, runtime } = session.sync.snapshot;
  const people = actors.map(({ key, at, size, mode }): SettlingActor => ({ id: key, name: session.crew.find(key)?.person.name ?? "Істота", at, size, mode }));
  const { blocked, homeless } = planActorPlaces(session.stage.space, people);
  return { problems: [...inspectWorld(document, [], runtime, session.stage.space), ...describeHomeless(homeless)], blocked };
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
  const publish = async () => {
    setIsBusy(true);
    const reply = await editor.sync.publish(blocked.length > 0);
    if (reply.ok) {
      await editor.session.sync.refresh();
      editor.notify("Опубліковано. Гравці вже бачать новий світ.");
    } else {
      if (reply.problems.length) editor.store.setState({ problems: reply.problems });
      editor.notify(REFUSALS[reply.reason], true);
    }
    setIsBusy(false);
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">Гравці бачать лише опубліковане. Чернетка зберігається сама й лишається вашою.</p>
      <ChangeList changes={changes} />
      <ProblemList problems={problems ?? []} />
      {blocked.length ? <BlockedActors actors={blocked} /> : null}
      <div className="grid"><PanelButton icon={isBusy ? Loader2 : Upload} tone="main" isDisabled={isBusy || errors > 0 || (!count && !changes.hasSettings)} onClick={() => void publish()}>{isBusy ? "Публікуємо…" : errors ? "Спершу виправте помилки" : blocked.length ? "Відсунути на найближче вільне місце й опублікувати" : "Опублікувати"}</PanelButton></div>
      <VersionList />
    </div>
  );
}

function ChangeList({ changes: { added, changed, removed, hasSettings } }: { changes: WorldChanges }) {
  const editor = useEditor();
  const parts = [["Додано", added], ["Змінено", changed], ["Прибрано", removed]] as const;
  if (!hasSettings && parts.every(([, nodes]) => !nodes.length)) return <p className="flex items-center gap-2 text-sm text-slate-400"><CircleCheck className="h-4 w-4 shrink-0" aria-hidden />Чернетка збігається з опублікованим світом.</p>;
  return (
    <PanelPart title="Що зміниться для гравців">
      <ul className="space-y-0.5 text-sm text-slate-300">
        {parts.map(([label, nodes]) => nodes.length ? (
          <li key={label}>
            <button type="button" disabled={nodes === removed} onClick={() => { editor.select(nodes.map(({ id }) => id)); editor.focusOn(nodes); editor.store.setState({ panel: "publish" }); }} className="flex min-h-11 w-full items-baseline gap-2 rounded-xl px-2 py-2 text-left enabled:hover:bg-white/10">
              <span className="shrink-0">{label}</span>
              <span className="min-w-0 flex-1 truncate text-slate-400">{nodes.slice(0, 3).map(nameNode).join(", ")}</span>
              <span className="shrink-0 tabular-nums">{countThings(nodes.length)}</span>
            </button>
          </li>
        ) : null)}
        {hasSettings ? <li className="px-2 py-2">Змінено час, погоду, поверхи або землю довкола</li> : null}
      </ul>
    </PanelPart>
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
  if (!problems.length) return <p role="status" className="flex items-center gap-2 text-sm text-slate-300"><CircleCheck className="h-4 w-4 shrink-0" aria-hidden />Перевірку пройдено, помилок немає.</p>;
  return (
    <PanelPart title={countWords(problems.length, "зауваження", "зауваження", "зауважень")}>
      <ul className="space-y-0.5">
        {problems.map(({ level, text, nodeId }, index) => {
          const Icon = level === "error" ? CircleAlert : TriangleAlert;
          return (
            <li key={`${nodeId ?? ""}-${index}`}>
              <button type="button" disabled={!nodeId} onClick={() => nodeId && show(nodeId)} className="flex min-h-11 w-full items-start gap-2 rounded-xl px-2 py-2.5 text-left text-sm text-slate-200 enabled:hover:bg-white/10">
                <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", level === "error" ? "text-rose-200" : "text-gold-200")} aria-label={level === "error" ? "Помилка" : "Попередження"} />
                <span className="min-w-0">{text}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </PanelPart>
  );
}

function VersionList() {
  const editor = useEditor();
  const versions = useEditorState((state) => state.versions);
  const current = useEditorState((state) => state.publishedRevision);
  const [busy, setBusy] = useState<number | null>(null);
  const restore = async (revision: number) => {
    const isSure = await askToConfirm({ title: `Повернути версію ${revision}?`, description: "Чернетка стане такою, як у цій версії. Крок можна скасувати, а гравці побачать зміну лише після публікації.", confirmLabel: "Повернути" });
    if (!isSure) return;
    setBusy(revision);
    const trouble = await editor.sync.restore(revision);
    setBusy(null);
    editor.notify(trouble ?? `У чернетці тепер версія ${revision}. Перегляньте її й опублікуйте.`, trouble !== null);
  };
  if (!versions.length) return null;
  return (
    <PanelPart title="Опубліковані версії">
      <ul>
        {versions.map(({ revision, createdAt }) => (
          <li key={revision} className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
            <span className="min-w-0 flex-1">Версія {revision}<span className="text-slate-400">, {new Date(createdAt).toLocaleString("uk-UA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>{revision === current ? <span className="block text-xs text-gold-200">Зараз у гравців</span> : null}</span>
            <PanelButton icon={busy === revision ? Loader2 : History} isDisabled={busy !== null} onClick={() => void restore(revision)}>Повернути</PanelButton>
          </li>
        ))}
      </ul>
    </PanelPart>
  );
}
