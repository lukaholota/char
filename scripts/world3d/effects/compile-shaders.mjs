/// node scripts/world3d/effects/compile-shaders.mjs [--break]
/// Складає й малює кожну програму ефектів у справжньому WebGL2: high/light × звичайний/зменшений рух. Vitest помилок GLSL не бачить.
/// Код 1 — програма не склалась, понад 16 текстур чи помилка GL. --break навмисно псує шейдер: код мусить бути 1.
/// Сервера й бази не треба: сторінку, скрипт і файли з public/ віддає сам Playwright.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import { chromium } from "playwright";

const ROOT = join(import.meta.dirname, "../../..");
const PUBLIC = join(ROOT, "public");
const PASS_LIMIT_MS = 300_000;
const TYPES = { js: "text/javascript", json: "application/json", wasm: "application/wasm", mp3: "audio/mpeg" };
const isBroken = process.argv.includes("--break");

const code = bundleStage();
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-audio-output"] });
const problems = [];
const page = await openPage();
for (const quality of isBroken ? ["high"] : ["high", "light"]) {
  for (const isCalm of isBroken ? [false] : [false, true]) {
    const name = `${quality}, ${isCalm ? "зменшений рух" : "звичайний рух"}`;
    const limit = setTimeout(() => finish([...problems, `${name}: час вийшов`]), PASS_LIMIT_MS);
    const { errors, ...counts } = await page.evaluate(drawEverything, { quality, isCalm });
    clearTimeout(limit);
    console.log(name, JSON.stringify(counts));
    problems.push(...errors.map((error) => `${name}: ${error}`));
  }
}
await finish(problems);

function bundleStage() {
  const folder = mkdtempSync(join(tmpdir(), "effect-shaders-"));
  const file = join(folder, "stage.js");
  try {
    execFileSync("bun", ["build", join(import.meta.dirname, "compile-shaders.entry.ts"), "--target=browser", "--define", 'process.env.NODE_ENV="production"', `--outfile=${file}`], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] });
    const text = readFileSync(file, "utf8");
    if (!isBroken) return text;
    const broken = text.replaceAll("uniform highp sampler2D uSceneColor;", "");
    if (broken === text) throw new Error("нема що псувати: оголошення uSceneColor змінилося");
    return broken;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

async function openPage() {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.on("console", (line) => /GL_|WebGL|hader/.test(line.text()) && problems.push(line.text().slice(0, 500)));
  page.on("pageerror", (error) => problems.push(error.message));
  await page.route("**/*", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<canvas></canvas><div></div>" });
    const file = normalize(join(PUBLIC, pathname));
    if (!file.startsWith(PUBLIC) || !existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ body: readFileSync(file), contentType: TYPES[pathname.split(".").pop()] ?? "application/octet-stream" });
  });
  await page.goto("http://shaders.test/");
  await page.addScriptTag({ content: code });
  return page;
}

async function finish(found) {
  await Promise.race([browser.close(), new Promise((resolve) => setTimeout(resolve, 3000))]);
  const unique = [...new Set(found)];
  console.log(unique.length ? `ПОМИЛКИ (${unique.length}):\n${unique.join("\n")}` : "усі програми ефектів склалися й намальовані");
  process.exit(unique.length ? 1 : 0);
}

/// Виконується на сторінці.
async function drawEverything({ quality, isCalm }) {
  const { GalleryStage, GALLERY_ENTRIES } = window;
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "width:800px;height:500px";
  document.querySelector("canvas").replaceWith(canvas);
  const gallery = new GalleryStage({ canvas, overlay: document.querySelector("div"), quality, isCalm, hour: 18, onTime() {} });
  gallery.resize(800, 500);
  await gallery.open();
  cancelAnimationFrame(gallery.frame);
  gallery.isPaused = true;
  if (!gallery.effects) return { errors: ["сцена не відкрилась"] };

  const { renderer, scene, rig } = gallery.stage;
  const gl = renderer.getContext();
  const errors = new Set();
  const materials = new Map();
  const isLinked = (program) => gl.getProgramParameter(program, gl.LINK_STATUS);
  scene.traverse((mesh) => { for (const material of [mesh.material].flat()) if (material?.isShaderMaterial) materials.set(material, mesh); });
  renderer.compile(scene, rig.camera);

  /// Слід читає projectionMatrix у фрагменті: міряємо саме намальовані, а не лише складені.
  const projections = [];
  for (const [material, mesh] of materials) {
    if (!material.uniforms.uHold) continue;
    const after = mesh.onAfterRender;
    mesh.onAfterRender = function (...args) {
      after.apply(this, args);
      const { program } = renderer.properties.get(material).currentProgram;
      if (isLinked(program)) projections.push(gl.getUniform(program, gl.getUniformLocation(program, "projectionMatrix"))[5]);
    };
  }
  const play = (entry, outcome) => {
    gallery.play({ entry, ruleset: "RULES_2014", outcome, isHidden: false, distanceFeet: 30, targetIndex: 0 });
    for (let frame = 0; frame < 24; frame += 1) {
      gallery.advance(0.09);
      gallery.stage.render(0.09);
      const error = gl.getError();
      if (error) errors.add(`${entry.key}: GL ${error}`);
    }
  };
  for (const entry of GALLERY_ENTRIES) {
    play(entry, "hit");
    if (!entry.spell) play(entry, "miss");
  }

  const samplers = ["SAMPLER_2D", "SAMPLER_3D", "SAMPLER_CUBE", "SAMPLER_2D_SHADOW", "SAMPLER_2D_ARRAY", "SAMPLER_2D_ARRAY_SHADOW", "SAMPLER_CUBE_SHADOW", "INT_SAMPLER_2D", "UNSIGNED_INT_SAMPLER_2D"].map((name) => gl[name]);
  const countTextures = (program) => Array.from({ length: gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) }, (_, index) => gl.getActiveUniform(program, index)).reduce((sum, { type, size }) => sum + (samplers.includes(type) ? size : 0), 0);
  const effects = new Set([...materials.keys()].map((material) => renderer.properties.get(material).currentProgram));
  if (effects.delete(undefined)) errors.add("є матеріал без програми");
  for (const { name, program } of renderer.info.programs) {
    if (!isLinked(program)) errors.add(`${name} не склалась: ${gl.getAttachedShaders(program)?.map((shader) => gl.getShaderInfoLog(shader)).filter(Boolean).join(" ") || gl.getProgramInfoLog(program)}`.slice(0, 500));
    else if (countTextures(program) > 16) errors.add(`${name}: ${countTextures(program)} текстур`);
  }
  for (const key of ["world-water", "world-terrain"]) if (!renderer.info.programs.some(({ cacheKey }) => cacheKey.includes(key))) errors.add(`${key}: програми немає, тож її не перевірено`);
  if (!projections.length || projections.some((scale) => !(scale > 0))) errors.add("слід намальовано з порожньою projectionMatrix");
  const mostTextures = Math.max(...[...effects].filter(({ program }) => isLinked(program)).map(({ program }) => countTextures(program)));
  const programs = renderer.info.programs.length;
  gallery.dispose();
  return { programs, effectMaterials: materials.size, effectPrograms: effects.size, washesDrawn: projections.length, mostTextures, errors: [...errors] };
}
