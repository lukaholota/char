/// bun scripts/world-previews/render.ts [ключ …] — перемальовує public/world3d/previews зі справжньої 3D-сцени.
import { join } from "node:path";
import { chromium } from "playwright";

/// Типів Bun у проєкті немає: тут лише те, чим користується скрипт.
declare const Bun: {
  build(options: { entrypoints: string[]; target: "browser"; define: Record<string, string> }): Promise<{ success: boolean; logs: unknown[]; outputs: { text(): Promise<string> }[] }>;
  serve(options: { port: number; fetch(request: Request): Response }): { port: number; stop(force: boolean): void };
  file(path: string): Blob;
  write(path: string, data: Uint8Array): Promise<number>;
};

const OUTPUT = "public/world3d/previews";
const PAGE = `<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{width:480px;height:320px}</style><canvas></canvas><script type="module" src="/stage-entry.js"></script>`;

const bundle = await Bun.build({ entrypoints: [join(import.meta.dirname, "stage-entry.ts")], target: "browser", define: { "process.env.NODE_ENV": '"production"' } });
if (!bundle.success) throw new AggregateError(bundle.logs, "Збірка стенда не вдалася");
const script = await bundle.outputs[0].text();

const server = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/") return new Response(PAGE, { headers: { "content-type": "text/html" } });
    if (pathname === "/stage-entry.js") return new Response(script, { headers: { "content-type": "text/javascript" } });
    return new Response(Bun.file(join("public", decodeURIComponent(pathname))));
  },
});

const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.on("pageerror", (error) => console.error(error.message));
page.on("console", (message) => { if (message.type() === "error" || message.type() === "warning") console.error(message.text()); });
await page.goto(`http://localhost:${server.port}/`);
await page.waitForFunction("window.renderScene");

const asked = process.argv.slice(2);
const keys = (await page.evaluate("window.sceneKeys")) as string[];
for (const key of asked.length ? asked : keys) {
  const picture = (await page.evaluate(`window.renderScene(${JSON.stringify(key)})`)) as string;
  await Bun.write(join(OUTPUT, `${key}.webp`), Buffer.from(picture.split(",")[1], "base64"));
  console.log(key);
}

await browser.close();
server.stop(true);
