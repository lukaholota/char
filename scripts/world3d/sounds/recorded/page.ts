/// bun scripts/world3d/sounds/recorded/page.ts  (after render.py and the videos in .shots/sound-proto/video)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

import recipes from "./recipes.json";

const PROTO = ".shots/sound-proto";
const VARIANTS = { current: "Як зараз", recorded: "Записи", hybrid: "Записи + синтез", epic: "Епічна (за BG3)" };
const REFERENCE = `${homedir()}/Downloads/fireball-baldur-s-gate-3.mp3`;

const leads: Record<string, number> = JSON.parse(readFileSync(`${PROTO}/video/leads.json`, "utf8"));

function buildSoundButton(label: string, src: string, lead: number | null) {
  return `<button type="button" aria-pressed="false"${lead === null ? "" : ` data-lead="${lead}"`}>${label}<audio preload="none" src="${src}"></audio></button>`;
}

function buildSpellCard([key, { title }]: [string, { title: string }]) {
  const buttons = Object.entries(VARIANTS)
    .filter(([variant]) => existsSync(`${PROTO}/mixes/${key}.${variant}.mp3`))
    .map(([variant, label]) => buildSoundButton(label, `mixes/${key}.${variant}.mp3`, leads[key]));
  if (key === "fireball" && existsSync(REFERENCE)) buttons.push(buildSoundButton("Еталон BG3 (твій файл, без відео)", `file://${REFERENCE}`, null));
  return `<section><h2>${title}</h2><video muted playsinline preload="metadata" src="video/${key}.mp4#t=0.5"></video><div>${buttons.join("")}</div></section>`;
}

const STYLE = `
body{margin:0 auto;max-width:1100px;padding:24px;background:#17130f;color:#f1e4c8;font:17px/1.45 Georgia,serif}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(480px,1fr));gap:24px}
h2{font-size:20px;margin:0 0 8px}
video{width:100%;aspect-ratio:3/2;border-radius:8px;background:#000}
section>div{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
button{font:inherit;min-height:44px;padding:8px 14px;border-radius:8px;border:1px solid #6b5a3c;background:#241d15;color:inherit;cursor:pointer}
button[aria-pressed=true]{background:#c89b3c;color:#17130f;border-color:#c89b3c}
label{display:flex;gap:12px;align-items:center;margin:0 0 20px}
@media (max-width:560px){main{grid-template-columns:1fr}}`;

const SCRIPT = `
let stopCurrent = () => {};
const volume = document.querySelector("input");
function play(button) {
  const wasPlaying = button.getAttribute("aria-pressed") === "true";
  stopCurrent();
  if (wasPlaying) return;
  const audio = button.querySelector("audio"), video = button.closest("section").querySelector("video");
  const lead = button.dataset.lead;
  audio.volume = Number(volume.value);
  audio.currentTime = 0;
  button.setAttribute("aria-pressed", "true");
  let timer;
  const startAudio = () => audio.play();
  if (lead === undefined) startAudio();
  else { video.currentTime = 0; video.play().then(() => { timer = setTimeout(startAudio, Number(lead) * 1000); }); }
  stopCurrent = () => { clearTimeout(timer); audio.pause(); video.pause(); button.setAttribute("aria-pressed", "false"); stopCurrent = () => {}; };
  audio.onended = () => button.setAttribute("aria-pressed", "false");
}
document.addEventListener("click", (event) => { const button = event.target.closest("button"); if (button) play(button); });`;

writeFileSync(`${PROTO}/index.html`, `<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Проба нових звуків заклять</title><style>${STYLE}</style>
<h1>Проба нових звуків: 12 заклять</h1>
<p>Кнопка запускає ефект разом зі звуком, повторне натискання зупиняє. Усі наші варіанти вирівняні за гучністю.</p>
<label>Гучність <input type="range" min="0" max="1" step="0.05" value="0.8"></label>
<main>${Object.entries(recipes).map(buildSpellCard).join("\n")}</main>
<script>${SCRIPT}</script></html>`);
console.log(`${PROTO}/index.html`);
