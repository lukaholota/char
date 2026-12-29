// node scripts/world3d/studio/shoot.mjs [day night] — перезнімає галявину майстерні з нашого ж світу в public/world3d/studio. Друкує середній колір для MEADOW_AVERAGE у hero/studio-meadow.ts.
import { build } from "esbuild";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const tree = path.resolve(import.meta.dirname, "../../.."), OUT = `${tree}/public/world3d/studio`;
const SIZES = [{ suffix: "", width: 4096, most: 350 }, { suffix: "-light", width: 2048, most: 150 }];

const bundle = (await build({ entryPoints: [`${import.meta.dirname}/stand.ts`], bundle: true, write: false, alias: { "@": `${tree}/src` }, format: "iife", logLevel: "error", define: { "process.env.NODE_ENV": '"production"' } })).outputFiles[0].contents;
const server = http.createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://stand");
  if (pathname === "/stand.js") return response.setHeader("content-type", "text/javascript").end(bundle);
  if (pathname === "/") return response.setHeader("content-type", "text/html").end('<!doctype html><body><script src="/stand.js"></script>');
  fs.createReadStream(path.join(tree, "public", pathname)).on("error", () => response.writeHead(404).end()).pipe(response);
}).listen(0, "127.0.0.1");
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });

/// Найкраща якість, з якою файл ще вкладається у свою вагу.
async function writeWithin(picture, file, most) {
  for (let quality = 88; quality >= 30; quality -= 4) {
    const bytes = await picture.clone().webp({ quality, effort: 6, smartSubsample: true }).toBuffer();
    if (bytes.length > most * 1024) continue;
    fs.writeFileSync(file, bytes);
    return `${(bytes.length / 1024).toFixed(1)} КіБ, якість ${quality}`;
  }
  throw new Error(`${file} не вкладається в ${most} КіБ`);
}

try {
  const page = await browser.newPage();
  page.on("console", (message) => message.type() === "error" && console.error(message.text().slice(0, 500)));
  page.on("pageerror", (error) => console.error(error));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction("window.stand");
  fs.mkdirSync(OUT, { recursive: true });
  const wanted = process.argv.slice(2);
  for (const light of wanted.length ? wanted : ["day", "night"]) {
    const { image, average } = await page.evaluate((light) => window.stand.shoot(light), light);
    const source = Buffer.from(image.split(",")[1], "base64");
    if (process.env.KEEP) fs.writeFileSync(`${process.env.KEEP}/${light}.png`, source);
    for (const { suffix, width, most } of SIZES)
      console.log(light + suffix, await writeWithin(sharp(source).removeAlpha().resize(width, width / 2, { kernel: "lanczos3" }), `${OUT}/${light}${suffix}.webp`, most));
    console.log(light, "середній колір", average.join(", "));
  }
} finally {
  await browser.close();
  server.close();
}
