"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { buildPullEdits, findFlatChanges, hasFlatChanges, type FlatChanges, type FlatDispute, type FlatFresh } from "@/rules/world3d/flat-scene/pull-changes";
import type { FlatSource } from "@/rules/world3d/flat-scene/scene";
import { nameNode } from "../editor-names";
import { PanelButton, PanelPart } from "./fields";
import { useEditor, useEditorState } from "./use-editor";

type State = { status: "idle" | "loading" | "done" } | { status: "error"; message: string } | { status: "ready"; fresh: FlatFresh; isPictureChanged: boolean };

const NO_LINK = "Цю сцену створено раніше, звʼязку з 2D немає. Створіть 3D із 2D-сцени ще раз";
const OTHER_SHAPE = "Мапа в 2D іншої форми. Створіть нову 3D-сцену";
const UNREAD = "Не вдалося прочитати 2D-сцену — спробуйте ще раз";
const ASPECT_DRIFT = 0.01;
const DISPUTES = {
  both: { story: "Змінено і в 2D, і в 3D", mine: "Лишити моє", theirs: "Взяти з 2D" },
  goneIn2d: { story: "У 2D цього вже немає", mine: "Лишити", theirs: "Прибрати" },
  goneIn3d: { story: "Ви прибрали це з 3D, а в 2D воно змінилось", mine: "Не повертати", theirs: "Повернути" },
} as const;

const readAspect = (url: string) =>
  new Promise<number | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth / image.naturalHeight);
    image.onerror = () => resolve(null);
    image.src = url;
  });

export function FlatChangesPanel() {
  const source = useEditorState((state) => state.document.settings.source);
  const hasPicture = useEditorState((state) => state.document.settings.underlay !== undefined);
  if (source) return <PanelPart title="Зміни з 2D"><PullFlow source={source} /></PanelPart>;
  return hasPicture ? <PanelPart title="Зміни з 2D"><p className="text-sm text-slate-400">{NO_LINK}</p></PanelPart> : null;
}

function PullFlow({ source }: { source: FlatSource }) {
  const editor = useEditor();
  const [state, setState] = useState<State>({ status: "idle" });
  useEffect(() => () => editor.showGesture(null), [editor]);
  const pull = async () => {
    setState({ status: "loading" });
    const { sessionId, sceneId } = editor.session.context.world;
    try {
      const { pullFlatSceneAction } = await import("@/lib/actions/game-sessions");
      const result = await pullFlatSceneAction(sessionId, sceneId);
      if (!result.ok) return setState({ status: "error", message: result.error });
      const { changedPictureUrl, ...fresh } = result.value;
      const aspect = changedPictureUrl ? await readAspect(changedPictureUrl) : null;
      if (aspect !== null && Math.abs(aspect / source.choice.aspect - 1) > ASPECT_DRIFT) return setState({ status: "error", message: OTHER_SHAPE });
      setState({ status: "ready", fresh, isPictureChanged: changedPictureUrl !== null });
    } catch (error) {
      console.error("Зміни з 2D не прочитано", error);
      setState({ status: "error", message: UNREAD });
    }
  };
  return (
    <>
      {state.status === "ready" ? (
        <ChangeList source={source} fresh={state.fresh} isPictureChanged={state.isPictureChanged} onDone={(isApplied) => setState({ status: isApplied ? "done" : "idle" })} />
      ) : (
        <div className="grid">
          <PanelButton tone="main" icon={RefreshCw} isDisabled={state.status === "loading"} onClick={() => void pull()}>{state.status === "loading" ? "Читаємо 2D-сцену…" : "Підтягнути зміни з 2D"}</PanelButton>
        </div>
      )}
      {state.status === "error" ? <p role="alert" className="text-sm text-rose-200">{state.message}</p> : null}
      {state.status === "done" ? <p role="status" ref={(note) => note?.scrollIntoView?.({ block: "nearest" })} className="text-sm text-slate-300">Зміни перенесено. «Скасувати» поверне все, як було.</p> : null}
    </>
  );
}

type ListProps = { source: FlatSource; fresh: FlatFresh; isPictureChanged: boolean; onDone: (isApplied: boolean) => void };

function ChangeList({ source, fresh, isPictureChanged, onDone }: ListProps) {
  const editor = useEditor();
  const nodes = useEditorState((state) => state.document.nodes);
  const changes = useMemo(() => findFlatChanges(nodes, source, fresh), [nodes, source, fresh]);
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());
  const isTaken = ({ key, isTakenByDefault }: FlatDispute) => choices.get(key) ?? isTakenByDefault;
  const preview = ({ mine, theirs }: FlatDispute, isShowingTheirs: boolean) => {
    editor.focusOn(mine.length ? mine : theirs);
    editor.showGesture(isShowingTheirs ? { put: theirs, remove: mine.map(({ id }) => id).filter((id) => !theirs.some((node) => node.id === id)) } : null);
  };
  const choose = (disputes: readonly FlatDispute[], isFrom2d: boolean) => setChoices((known) => new Map([...known, ...disputes.map(({ key }) => [key, isFrom2d] as const)]));
  const apply = () => {
    editor.showGesture(null);
    const picked = new Set(changes.disputes.filter(isTaken).map(({ key }) => key));
    if (editor.commit("Зміни з 2D", buildPullEdits(editor.document, source, fresh, changes, picked))) onDone(true);
  };
  const close = () => {
    editor.showGesture(null);
    onDone(false);
  };
  const pictureNote = isPictureChanged ? <p className="text-sm text-slate-400">Картинку мапи в 2D замінено. У 3D лишається стара.</p> : null;
  if (!hasFlatChanges(changes)) {
    return (
      <>
        <p role="status" className="text-sm text-slate-300">У 2D нічого нового.</p>
        {pictureNote}
        <div className="grid"><PanelButton onClick={close}>Добре</PanelButton></div>
      </>
    );
  }
  return (
    <>
      <ChangeSummary changes={changes} />
      {pictureNote}
      {changes.disputes.length ? (
        <>
          <p className="text-sm text-slate-300">Виберіть самі: {changes.disputes.length}</p>
          <div className="grid grid-cols-2 gap-2">
            <PanelButton onClick={() => choose(changes.disputes, false)}>Усі мої</PanelButton>
            <PanelButton onClick={() => choose(changes.disputes, true)}>Усі з 2D</PanelButton>
          </div>
          <ul className="space-y-3">
            {changes.disputes.map((dispute) => {
              const words = DISPUTES[dispute.reason];
              const pick = (isFrom2d: boolean) => {
                choose([dispute], isFrom2d);
                preview(dispute, isFrom2d);
              };
              return (
                <li key={dispute.key} className="space-y-1">
                  <button type="button" onClick={() => preview(dispute, isTaken(dispute))} className="flex min-h-11 w-full flex-col justify-center rounded-xl text-left hover:bg-white/10">
                    <span className="text-sm text-slate-100">{nameNode((dispute.mine[0] ?? dispute.theirs[0])!)}</span>
                    <span className="text-sm text-slate-400">{words.story}</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <PanelButton isOn={!isTaken(dispute)} onClick={() => pick(false)}>{words.mine}</PanelButton>
                    <PanelButton isOn={isTaken(dispute)} onClick={() => pick(true)}>{words.theirs}</PanelButton>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <PanelButton onClick={close}>Не зараз</PanelButton>
        <PanelButton tone="main" onClick={apply}>Застосувати</PanelButton>
      </div>
    </>
  );
}

function ChangeSummary({ changes: { added, updated, redrawn, absent, isResized } }: { changes: FlatChanges }) {
  const lines = [
    added && `Нове з 2D: ${added}`,
    updated && `Оновиться: ${updated}`,
    redrawn && `Оновиться через нову версію перенесення: ${redrawn}`,
    absent && `Прибране вами з 3D не повернеться: ${absent}`,
    isResized && "Мапа стала іншого розміру, картинка на підлозі теж",
  ].filter(Boolean);
  return <ul className="space-y-1 text-sm text-slate-300">{lines.map((line) => <li key={String(line)}>{line}</li>)}</ul>;
}
