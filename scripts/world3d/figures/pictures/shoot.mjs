// node scripts/world3d/figures/pictures/shoot.mjs [species-man species-woman hair beard horns cats face outfit] — перезнімає картинки редактора героя з цього дерева: аркуші в public/world3d/figures/pictures і перелік pictures.json. Далі: python3 scripts/world3d/figures/manifest.py public/world3d/figures
import { build } from "esbuild";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const tree = path.resolve(import.meta.dirname, "../../../..");
const LIST = `${tree}/src/rules/world3d/heroes/pictures.json`, OUT = `${tree}/public/world3d/figures/pictures`;
const SIZE = 192, COLUMNS = 8, QUALITY = { quality: 68, alphaQuality: 70, effort: 6, smartSubsample: true };

const bundle = (await build({ entryPoints: [`${import.meta.dirname}/stand.ts`], bundle: true, write: false, alias: { "@": `${tree}/src` }, format: "iife", logLevel: "error", define: { "process.env.NODE_ENV": '"production"' } })).outputFiles[0].contents;
const server = http.createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://stand");
  if (pathname === "/stand.js") return response.setHeader("content-type", "text/javascript").end(bundle);
  if (pathname === "/") return response.setHeader("content-type", "text/html").end('<!doctype html><body><script src="/stand.js"></script>');
  fs.createReadStream(path.join(tree, "public", pathname)).on("error", () => response.writeHead(404).end()).pipe(response);
}).listen(0, "127.0.0.1");
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });

try {
  const page = await browser.newPage();
  const loading = new Set();
  page.on("request", (request) => loading.add(request));
  for (const end of ["requestfinished", "requestfailed"]) page.on(end, (request) => loading.delete(request));
  page.on("console", (message) => message.type() === "error" && console.error(message.text().slice(0, 500)));
  page.on("pageerror", (error) => console.error(error));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction("window.stand");
  const waitForLoads = async () => { for (let quiet = 0; quiet < 4; quiet = loading.size ? 0 : quiet + 1) await page.waitForTimeout(100); };

  const sheets = await page.evaluate(() => window.stand.listCells());
  const list = JSON.parse(fs.readFileSync(LIST, "utf8")), wanted = process.argv.slice(2);
  fs.mkdirSync(OUT, { recursive: true });
  for (const [set, cells] of Object.entries(sheets).filter(([set]) => !wanted.length || wanted.includes(set))) {
    const rows = Math.ceil(cells.length / COLUMNS), pictures = [];
    for (const [at, cell] of cells.entries()) {
      await page.evaluate(([set, at]) => window.stand.bring(set, at), [set, at]);
      await waitForLoads();
      const image = await page.evaluate(() => window.stand.shoot());
      const input = await sharp(Buffer.from(image.split(",")[1], "base64")).resize(SIZE, SIZE).png().toBuffer();
      pictures.push({ input, left: (at % COLUMNS) * SIZE, top: Math.floor(at / COLUMNS) * SIZE });
      console.log(`${process.uptime().toFixed(0)} с`, set, cell);
    }
    const file = `${OUT}/${set}.webp`;
    await sharp({ create: { width: COLUMNS * SIZE, height: rows * SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(pictures).webp(QUALITY).toFile(file);
    list[set] = { columns: COLUMNS, rows, cells };
    fs.writeFileSync(LIST, `${JSON.stringify(list, null, 1)}\n`);
    console.log(set, cells.length, "клітинок", (fs.statSync(file).size / 1024).toFixed(1), "КіБ");
  }
} finally {
  await browser.close();
  server.close();
}
