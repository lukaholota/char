import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PerspectiveCamera, Scene } from "three";
import { afterEach, beforeEach, vi } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { EditorPanels, WorldEditor } from "@/components/games/world3d/editor";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { GameSceneListItem } from "@/rules/game-scenes";
import { ASSET_QUOTA } from "@/rules/world3d/assets/limits";
import { EMPTY_RUNTIME, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import type { DraftEdit, DraftReply, PublishReply, WorldActorView } from "@/rules/world3d/protocol";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

export const PREFAB_CONFLICT = "Заготовку щойно змінено в іншій вкладці. Оновіть список.";

const buildScene = (id: number, name: string, patch: Partial<GameSceneListItem> = {}): GameSceneListItem => ({ id, name, folder: "", hasMap: false, isWorld: false, isActive: false, ...patch });
/// Друга — та, яку правлять, четверта порожня: в обидві вести нікуди.
const CAMPAIGN_SCENES = [buildScene(1, "Ліс", { isWorld: true }), buildScene(2, "Корчма", { isWorld: true }), buildScene(3, "Мапа міста", { hasMap: true }), buildScene(4, "Порожня")];

/// Сервер у памʼяті: ревізія на вузол і відмова на чужу зміну, як у справжнього.
export class DraftServer {
  readonly nodes = new Map<string, { revision: number; doc: WorldNode }>();
  readonly prefabs = new Map<number, { id: number; name: string; revision: number; nodeCount: number; updatedAt: string; nodes: WorldNode[] }>();
  published: WorldDocument;
  settings: WorldDocument["settings"];
  revision = 1;
  actors: WorldActorView[] = [];
  constructor(document: WorldDocument) {
    this.published = document;
    this.settings = document.settings;
    for (const doc of document.nodes) this.nodes.set(doc.id, { revision: 1, doc });
  }

  answer(url: string, init?: RequestInit): unknown {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.startsWith("/api/world-prefabs")) return this.answerLibrary(Number(url.split("/")[3]), init?.method, body);
    if (url.endsWith("/world-assets") && url.startsWith("/api/game-sessions/")) return { assets: [] };
    if (url.startsWith("/api/world-assets")) return { assets: [], used: { assets: 0, bytes: 0 }, quota: ASSET_QUOTA, canImport: true };
    if (url.endsWith("/publish")) return body?.restore ? this.restore() : this.publish(body?.moveActors);
    return body ? this.save(body) : { draftRevision: this.revision, settingsRevision: 1, publishedRevision: 1, settings: this.settings, nodes: [...this.nodes.values()], versions: [] };
  }

  changeByOther(doc: WorldNode) {
    this.revision += 1;
    this.nodes.set(doc.id, { revision: this.revision, doc });
  }

  private answerLibrary(id: number, method = "GET", body: { name: string; nodes?: WorldNode[]; revision?: number } | null) {
    if (method === "DELETE") return { ok: this.prefabs.delete(id) };
    if (method === "PUT" && body) return this.changePrefab(id, body);
    if (id) return this.prefabs.get(id);
    if (!body?.nodes) return { prefabs: [...this.prefabs.values()] };
    const prefab = { name: body.name, nodes: body.nodes, id: this.prefabs.size + 1, revision: 1, nodeCount: body.nodes.length, updatedAt: "2026-12-24T00:00:00.000Z" };
    this.prefabs.set(prefab.id, prefab);
    return prefab;
  }

  /// Стара ревізія — та сама відмова, що в prefab-request.ts.
  private changePrefab(id: number, { name, nodes, revision }: { name: string; nodes?: WorldNode[]; revision?: number }) {
    const known = this.prefabs.get(id);
    if (!known || known.revision !== revision) return new Response(JSON.stringify({ error: "conflict", message: PREFAB_CONFLICT }), { status: 409 });
    const saved = { ...known, name, revision: known.revision + 1, ...(nodes && { nodes, nodeCount: nodes.length }) };
    this.prefabs.set(id, saved);
    return saved;
  }

  private save({ edits, settings }: { edits: DraftEdit[]; settings?: WorldDocument["settings"] }): DraftReply {
    const conflicts = edits.filter(({ nodeId, baseRevision }) => (this.nodes.get(nodeId)?.revision ?? null) !== baseRevision);
    if (conflicts.length) return { ok: false, reason: "conflict", conflicts: conflicts.map(({ nodeId }) => ({ nodeId, revision: this.nodes.get(nodeId)?.revision ?? null, doc: this.nodes.get(nodeId)?.doc ?? null })) };
    this.revision += 1;
    for (const { nodeId, doc } of edits) {
      if (doc) this.nodes.set(nodeId, { revision: this.revision, doc });
      else this.nodes.delete(nodeId);
    }
    this.settings = settings ?? this.settings;
    return { ok: true, draftRevision: this.revision, settingsRevision: 1 };
  }

  private restore(): DraftReply {
    this.revision += 1;
    this.nodes.clear();
    for (const doc of this.published.nodes) this.nodes.set(doc.id, { revision: this.revision, doc });
    this.settings = this.published.settings;
    return { ok: true, draftRevision: this.revision, settingsRevision: 1 };
  }

  private publish(isMovingActors: boolean): PublishReply {
    if (this.actors.length && !isMovingActors) return { ok: false, reason: "problems", problems: [] };
    this.actors = [];
    this.published = { settings: this.settings, nodes: [...this.nodes.values()].map(({ doc }) => doc) };
    return { ok: true, publishedRevision: 2, problems: [] };
  }
}

/// Полотно jsdom не малює, тож справжні лише камера й простір; решта сцени приймає виклики мовчки.
const SCREEN = { width: 900, height: 600 };
function openSession(server: DraftServer, myUserId: number) {
  const camera = new PerspectiveCamera(50, 1.5, 0.1, 500);
  camera.position.set(0, 20, 20);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const stage = {
    scene: new Scene(), space: buildWorldSpace(server.published.nodes), world: { show: vi.fn(), findPart: vi.fn(), ground: readGround([]) }, rock: new RockCut(),
    shared: { uDeep: { value: 0.055 } }, cutaway: { show: vi.fn(), findTopLimit: () => Infinity, isWhole: false }, rig: { camera, now: { distance: 28 }, want: { yaw: 0, pitch: 0.8, target: { x: 0, y: 0, z: 0 } } },
  };
  const hud = createWorldHudStore();
  hud.setState({ actors: server.actors });
  stage.scene.environmentIntensity = 0.3;
  const sync = { document: server.published, snapshot: { actors: server.actors, runtime: EMPTY_RUNTIME }, refresh: async () => { sync.document = server.published; hud.setState({ actors: server.actors }); sync.snapshot.actors = server.actors; } };
  return {
    context: { world: { sessionId: 1, sceneId: 2 }, readView: () => ({ myUserId, scenes: CAMPAIGN_SCENES }), hud, overlay: document.createElement("div"), host: Object.defineProperties(document.createElement("div"), { clientWidth: { value: SCREEN.width }, clientHeight: { value: SCREEN.height } }), readSize: () => SCREEN },
    stage, sync, crew: { find: () => null }, navigator: { mode: "free", setMode: vi.fn(), lookAt: vi.fn() }, wake: vi.fn(), takeTool: vi.fn(),
    showPreview: vi.fn((shown: WorldDocument | null) => { stage.space = buildWorldSpace((shown ?? server.published).nodes); }),
  };
}

function buildStorage() {
  const kept = new Map<string, string>();
  return {
    get length() { return kept.size; }, key: (index: number) => [...kept.keys()][index] ?? null, clear: () => kept.clear(),
    getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key),
  };
}

export const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
export const countKind = (editor: WorldEditor, kind: WorldNode["kind"]) => editor.document.nodes.filter((node) => node.kind === kind).length;

/// Справжній редактор над сервером у памʼяті; хуки ставлять свій сервер і сховище на кожен тест.
export function prepareEditorBench(world = buildWorldFromTemplate("empty")) {
  const opened: WorldEditor[] = [];
  const bench = {
    server: new DraftServer(world),
    async openBare(myUserId = 7) {
      const editor = await WorldEditor.open(openSession(bench.server, myUserId) as never);
      opened.push(editor);
      return editor;
    },
    async openEditor(onClose = vi.fn(), myUserId = 7) {
      const editor = await bench.openBare(myUserId);
      render(<EditorPanels editor={editor} isFullscreen={false} onFullscreen={vi.fn()} onClose={onClose} />);
      return editor;
    },
  };
  beforeEach(() => {
    vi.stubGlobal("localStorage", buildStorage());
    bench.server = new DraftServer(world);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { const reply = bench.server.answer(url, init); return reply instanceof Response ? reply : new Response(JSON.stringify(reply)); }));
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
  });
  /// Останнє збереження закритого редактора має дійти до свого сервера, а не до сервера наступного тесту.
  afterEach(async () => {
    cleanup();
    await Promise.all(opened.splice(0).map((editor) => { editor.dispose(); return editor.sync.flush(); }));
    vi.unstubAllGlobals();
  });
  return bench;
}
