"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { editSceneTerrainAction } from "@/lib/actions/game-scene-tools";
import { applyTerrainEdit, findReverseEdit, type SceneTerrain, type TerrainEdit, type TerrainItem } from "@/rules/map-terrain";
import { pushUndoStep } from "./map-history";

type SceneRef = { sessionId: number; sceneId: number };
type SceneDoc = SceneTerrain & { pending: TerrainEdit[]; shown: TerrainItem[] };

const NETWORK_ERROR = "Не вдалося зберегти. Перевірте звʼязок і спробуйте ще раз.";
const RETRY_DELAY_MS = 4000;
const NOTHING: TerrainItem[] = [];

const useDocs = create<Record<number, SceneDoc>>(() => ({}));
const loading = new Map<number, Promise<void>>();
let lastSend: Promise<void> = Promise.resolve();

const readDoc = (sceneId: number): SceneDoc => useDocs.getState()[sceneId] ?? { revision: 0, items: NOTHING, pending: [], shown: NOTHING };
export const readShownTerrain = (sceneId: number) => readDoc(sceneId).shown;

function saveDoc(sceneId: number, doc: Omit<SceneDoc, "shown">) {
  useDocs.setState({ [sceneId]: { ...doc, shown: doc.pending.reduce((items, edit) => applyTerrainEdit(items, edit), doc.items) } });
}

/// Місцевість важка, тож у вигляді кімнати їде лише номер правки, а саму її дочитуємо, коли номер виріс.
export function useSceneTerrain(sessionId: number, sceneId: number | null, serverRevision: number): TerrainItem[] | null {
  const doc = useDocs((docs) => (sceneId === null ? undefined : docs[sceneId]));
  const isBehind = sceneId !== null && serverRevision > (doc?.revision ?? 0) && !doc?.pending.length;
  useEffect(() => {
    if (!isBehind || sceneId === null) return;
    const load = () => void loadTerrain({ sessionId, sceneId });
    load();
    const timer = window.setInterval(load, RETRY_DELAY_MS);
    return () => window.clearInterval(timer);
  }, [isBehind, sceneId, sessionId]);
  if (doc) return doc.shown;
  return serverRevision > 0 ? null : NOTHING;
}

function loadTerrain(scene: SceneRef): Promise<void> {
  const current = loading.get(scene.sceneId);
  if (current) return current;
  const request = fetchTerrain(scene).catch(() => undefined).finally(() => loading.delete(scene.sceneId));
  loading.set(scene.sceneId, request);
  return request;
}

async function fetchTerrain({ sessionId, sceneId }: SceneRef) {
  const response = await fetch(`/api/game-sessions/${sessionId}/scenes/${sceneId}/terrain`, { cache: "no-store" });
  if (!response.ok) return;
  const loaded = (await response.json()) as SceneTerrain;
  const doc = readDoc(sceneId);
  if (loaded.revision >= doc.revision) saveDoc(sceneId, { ...doc, revision: loaded.revision, items: reuseSameItems(doc.items, loaded.items) });
}

/// Незмінні записи лишаємо тими самими обʼєктами: полотно домальовує лише нове.
function reuseSameItems(known: readonly TerrainItem[], loaded: TerrainItem[]): TerrainItem[] {
  const knownById = new Map(known.map((item) => [item.id, item]));
  return loaded.map((item) => {
    const before = knownById.get(item.id);
    return before && JSON.stringify(before) === JSON.stringify(item) ? before : item;
  });
}

export function changeTerrain(scene: SceneRef, edit: TerrainEdit) {
  const reverse = findReverseEdit(readShownTerrain(scene.sceneId), edit);
  pushUndoStep(scene.sceneId, { undo: () => sendEdit(scene, reverse), redo: () => sendEdit(scene, edit) });
  sendEdit(scene, edit);
}

/// Правки йдуть на сервер по одній і в тому порядку, в якому їх зробили.
function sendEdit(scene: SceneRef, edit: TerrainEdit) {
  const doc = readDoc(scene.sceneId);
  saveDoc(scene.sceneId, { ...doc, pending: [...doc.pending, edit] });
  lastSend = lastSend.then(() => saveEdit(scene, edit));
}

async function saveEdit(scene: SceneRef, edit: TerrainEdit) {
  const result = await editSceneTerrainAction(scene.sessionId, scene.sceneId, edit).catch(() => ({ ok: false as const, error: NETWORK_ERROR }));
  if (!result.ok) toast.error(result.error);
  const doc = readDoc(scene.sceneId);
  const pending = doc.pending.filter((each) => each !== edit);
  if (!result.ok) return saveDoc(scene.sceneId, { ...doc, pending });
  const isOnlyOurs = result.value.revision === doc.revision + 1;
  saveDoc(scene.sceneId, { items: applyTerrainEdit(doc.items, edit), revision: isOnlyOurs ? result.value.revision : doc.revision, pending });
  if (!isOnlyOurs) await loadTerrain(scene);
}

export function resetTerrainDocs() {
  loading.clear();
  useDocs.setState({}, true);
}
