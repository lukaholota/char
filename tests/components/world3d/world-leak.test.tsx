// @vitest-environment jsdom
import { dirname, resolve } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { build } from "esbuild";
import { afterEach, expect, it, vi } from "vitest";
import type { GraphicsChoice } from "@/components/games/world3d/SettingsPanel";
import type { WorldRoomProps } from "@/components/games/world3d/WorldRoom";
import { useModelTrial, type ModelTrial } from "@/components/games/hero-workshop/model-trial";

/// jsdom підміняє Uint8Array, а esbuild звіряє його з рідним.
vi.hoisted(() => { globalThis.Uint8Array = new TextEncoder().encode("").constructor as Uint8ArrayConstructor; });

const ROOM = resolve("src/components/games/world3d/WorldRoom.tsx");
const REBUILDS = 6;
const opened: WeakRef<object>[] = [];
/// Як і справжня сесія, тримає все, що їй дали, і причину виходу: стек помилки тримає замикання, крізь які її закрили. Звичайна функція, а не vi.fn: той запамʼятав би кожну сесію.
vi.mock("@/components/games/world3d/session/world-session", () => ({
  WorldSession: {
    open: async (props: { hud: { setState: (state: object) => void } }) => {
      const session = {
        props, context: { stage: {} }, crew: { hiddenKey: "hero:1", find: () => null, list: () => [] }, sync: { snapshot: {}, document: {} },
        stage: { rig: { want: { yaw: 0, pitch: 0, distance: 1, target: { x: 0, z: 0, clone: () => ({ x: 0, z: 0 }) } }, look: () => {} } },
        navigator: { setMode: () => {}, lookAt: () => {} }, hands: { select: () => {} },
        reason: null as Error | null, wake: () => {}, dispose: () => { session.reason = new Error("вийшли"); }, refresh: () => {}, showPeople: () => {}, limitFrames: () => {}, takeTool: () => {}, startCast: () => {},
      };
      opened.push(new WeakRef(session));
      props.hud.setState({ phase: "ready" });
      return session;
    },
  },
}));
vi.mock("@/components/games/use-room-hero-sheet", () => ({ useRoomHeroSheetOpener: () => vi.fn() }));
vi.mock("@/components/games/world3d/WorldCards", () => ({ WorldCards: () => null }));
vi.mock("@/components/games/world3d/actors/actor-label", () => ({ watchLabelSight: () => () => {} }));
vi.mock("@/components/games/world3d/WorldRail", () => ({
  WorldRail: ({ choice, onChoice }: { choice: GraphicsChoice; onChoice: (choice: GraphicsChoice) => void }) => <button onClick={() => onChoice({ ...choice, quality: choice.quality === "high" ? "economy" : "high" })}>Інша графіка</button>,
}));
vi.mock("@/components/games/world3d/editor", () => ({
  WorldEditor: { open: async (session: object) => ({ session, sync: { noticeRemote: () => {} }, dispose: () => {} }) },
  EditorPanels: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>До гри</button>,
}));
vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));

/// Кімната така, як у збірці. Мініфікатор Next вбудовує хуки й функції в компонент, і їхні замикання починають бачити сесію: у вихідному коді цього витоку немає.
async function loadBuiltRoom() {
  const { outputFiles, metafile } = await build({
    entryPoints: [ROOM], bundle: true, write: false, metafile: true, format: "cjs", supported: { "dynamic-import": false }, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "only-room", setup: (plugin) => plugin.onResolve({ filter: /.*/ }, ({ kind, path }) => (kind === "entry-point" || /^\.\/(keep-place|keep-focus)$/.test(path) ? undefined : { path: path.startsWith(".") ? resolve(dirname(ROOM), path) : path, external: true })) }],
  });
  const { loadBindings, minify } = await import("next/dist/build/swc");
  await loadBindings();
  const { code } = await minify(`(() => {${outputFiles[0].text}})()`, { compress: true, mangle: true });
  const paths = Object.values(metafile.outputs).flatMap(({ imports }) => imports.map(({ path }) => path));
  const modules = new Map(await Promise.all(paths.map(async (path) => [path, await import(/* @vite-ignore */ path)] as const)));
  const built = { exports: {} as typeof import("@/components/games/world3d/WorldRoom") };
  new Function("module", "require", code)(built, (path: string) => modules.get(path));
  return built.exports.WorldRoom;
}

setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc") as () => void;
const countLive = async () => {
  for (let pass = 0; pass < 3; pass++) {
    await new Promise((done) => setTimeout(done));
    collectGarbage();
  }
  return opened.filter((session) => session.deref()).length;
};

const props = { view: { id: 1, members: [], creatures: [], combat: null, canBuildWorlds: true, myRole: "GM" }, world: {}, snapshot: {}, isFullscreen: false, onPortraits: () => {}, onBeside: () => {}, onFullscreen: () => {}, onFail: () => {}, onExit: () => {} } as unknown as WorldRoomProps;

afterEach(() => {
  cleanup();
  opened.length = 0;
  useModelTrial.setState({ trial: null });
});

/// Кожне з цього лишає по собі ефекти, створені ще за першої сесії.
const BEFORE_REBUILDS: [string, (show: (props: WorldRoomProps) => void) => Promise<void>][] = [
  ["одразу", async () => {}],
  ["після повного екрана", async (show) => show({ ...props, isFullscreen: true })],
  ["після редактора", async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Будувати" }));
    fireEvent.click(await screen.findByRole("button", { name: "До гри" }));
  }],
  ["під час примірки моделі", async () => act(() => useModelTrial.setState({ trial: { name: "Орк" } as ModelTrial }))],
];

it.each(BEFORE_REBUILDS)("шість перебудов графіки %s: у памʼяті лише нинішній світ", async (_, prepare) => {
  const Room = await loadBuiltRoom();
  const { rerender } = render(<Room {...props} />);
  await vi.waitFor(() => expect(opened).toHaveLength(1));
  await screen.findByRole("button", { name: "Інша графіка" });
  await prepare((next) => rerender(<Room {...next} />));
  for (let rebuild = 1; rebuild <= REBUILDS; rebuild++) {
    fireEvent.click(await screen.findByRole("button", { name: "Інша графіка" }));
    await vi.waitFor(() => expect(opened).toHaveLength(rebuild + 1), { timeout: 3000 });
    await act(async () => undefined);
  }
  expect(await countLive()).toBe(1);
}, 30_000);
