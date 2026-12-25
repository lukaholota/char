// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { openRenderer } from "@/components/games/world3d/open-renderer";

const WORLD = "src/components/games/world3d";
const extension = { FIRST_VERTEX_CONVENTION_WEBGL: 0x8e4d, provokingVertexWEBGL: vi.fn() };
let hasExtension = true;

vi.mock("three", async (load) => ({
  ...(await load<typeof import("three")>()),
  WebGLRenderer: class {
    getContext() {
      return { getExtension: (name: string) => (hasExtension && name === "WEBGL_provoking_vertex" ? extension : null) };
    }
  },
}));

afterEach(() => { extension.provokingVertexWEBGL.mockClear(); hasExtension = true; });

it("бере значення трикутника з першої вершини, щоб Metal не копіював індекси на кожен виклик", () => {
  openRenderer({});
  expect(extension.provokingVertexWEBGL).toHaveBeenCalledExactlyOnceWith(extension.FIRST_VERTEX_CONVENTION_WEBGL);
});

it("працює й там, де браузер не має розширення", () => {
  hasExtension = false;
  expect(() => openRenderer({})).not.toThrow();
});

it("жоден файл 3D не відкриває рендерер в обхід спільного", () => {
  const files = readdirSync(WORLD, { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name));
  const own = files.filter((name) => /new (THREE\.)?WebGLRenderer\b/.test(readFileSync(join(WORLD, name), "utf8")));
  expect(own).toEqual(["open-renderer.ts"]);
});
