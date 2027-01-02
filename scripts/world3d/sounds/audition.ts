/// bun scripts/world3d/sounds/audition.ts && open .shots/sounds/index.html
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

import { CLIPS, CLIPS_FILE, LOOPS } from "@/components/games/world3d/sound/sound-catalog";
import { listCastSounds, type CastShow } from "@/rules/cast-show";
import { repeatShots, scheduleEffect } from "@/rules/world3d/spells/effect-timing";
import { findSpellPresentation, PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";

const METERS = 9;
const SOURCE = { key: "caster", x: 0, y: 0, radius: 1 };
const EDITIONS = { RULES_2014: "data/2014/spells.json", RULES_2024: "data/2024/normalized/spells.json" } as const;

const toKey = (name: string) => name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function listNames(file: string): Map<string, string> {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const spells: { engName: string; name: string }[] = Array.isArray(raw) ? raw : raw.spells;
  return new Map(spells.map(({ engName, name }) => [toKey(engName), name]));
}

function listSpells(ruleset: keyof typeof EDITIONS) {
  const names = listNames(EDITIONS[ruleset]);
  return PRESENTED_SPELLS.flatMap((key) => {
    const presentation = findSpellPresentation(ruleset, key);
    if (!presentation || !names.has(key)) return [];
    const schedule = scheduleEffect(presentation, repeatShots(presentation, 3, [METERS]));
    const hear = (outcome: "hit" | "miss") => {
      const marks = schedule.impacts.map((impactAt) => ({ key: "target", x: METERS, y: 0, radius: 1, outcome, isHurt: outcome === "hit", impactAt }));
      return listCastSounds({ presentation, schedule, source: SOURCE, aim: { x: METERS, y: 0 }, field: null, marks, seed: 1 } as unknown as CastShow).map(({ name, gain, delayMs }) => [name, gain, Math.round(delayMs)]);
    };
    return [{ key, name: names.get(key)!, hit: hear("hit"), miss: presentation.sounds.some(({ when }) => when) ? hear("miss") : null }];
  }).sort((a, b) => a.name.localeCompare(b.name, "uk"));
}

const readFiles = (folder: string) => readdirSync(`public/${folder}`).filter((file) => file.endsWith(".mp3")).sort().map((file) => [`${folder.split("/").pop()}/${file}`, `../../public/${folder}/${file}`]);

const data = {
  clips: CLIPS,
  spells: { RULES_2014: listSpells("RULES_2014"), RULES_2024: listSpells("RULES_2024") },
  files: [...Object.entries(LOOPS).map(([name, { file }]) => [`петля/${name}`, `../../public/world3d/sounds/${file}`]), ...readFiles("sounds/ambience"), ...readFiles("sounds/effects")],
  sprite: readFileSync(`public/world3d/sounds/${CLIPS_FILE}`).toString("base64"),
};

const page = `<!doctype html>
<html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Звуки VTT</title>
<style>
:root{color-scheme:dark}body{margin:0 auto;max-width:60rem;padding:0 1rem 4rem;font:16px/1.4 Georgia,serif;background:#0f172a;color:#e2e8f0}
header{position:sticky;top:0;background:#0f172a;padding:.75rem 0;display:flex;flex-wrap:wrap;gap:.5rem;border-bottom:1px solid #334155}
input,select,button{font:inherit;color:inherit;background:#1e293b;border:1px solid #334155;border-radius:.5rem;min-height:2.5rem;padding:0 .75rem}
button{cursor:pointer}button:hover{background:#334155}#search{flex:1;min-width:14rem}h2{margin:1.5rem 0 .5rem;font-size:1.1rem}
ul{list-style:none;margin:0;padding:0}li{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem;padding:.4rem 0;border-bottom:1px solid #1e293b}
li>b{flex:1;min-width:14rem;font-weight:normal}small{color:#94a3b8}audio{height:2.5rem}
</style>
<header><input id="search" type="search" placeholder="Заклинання або звук: вогнекуля, fireball, fire-burst…" aria-label="Пошук" autofocus>
<select id="edition" aria-label="Редакція"><option value="RULES_2014">2014</option><option value="RULES_2024">2024</option></select><button id="stop">■ Стоп (Esc)</button></header>
<h2>Заклинання <small id="count"></small></h2><ul id="spells"></ul>
<h2>Кліпи <small>число — у скількох заклинаннях; натисни, щоб побачити їх</small></h2><ul id="clips"></ul>
<h2>Фон і ефекти сцени</h2><ul id="files"></ul>
<script>
const DATA = ${JSON.stringify(data)};
const $ = (id) => document.getElementById(id);
let audio, sprite, playing = [];
const stop = () => { playing.forEach((source) => source.stop()); playing = []; document.querySelectorAll("audio").forEach((player) => player.pause()); };
async function play(sounds) {
  if (!audio) { audio = new AudioContext(); sprite = audio.decodeAudioData(Uint8Array.from(atob(DATA.sprite), (c) => c.charCodeAt(0)).buffer); }
  await audio.resume();
  const buffer = await sprite;
  stop();
  const out = new DynamicsCompressorNode(audio, { threshold: -14, ratio: 4, attack: 0.004, release: 0.18 });
  out.connect(audio.destination);
  const takes = {};
  for (const [name, gain, delayMs, take] of sounds) {
    const list = DATA.clips[name];
    if (!list) continue;
    const index = take ?? (takes[name] = (takes[name] ?? -1) + 1) % list.length;
    const source = new AudioBufferSourceNode(audio, { buffer }), level = new GainNode(audio, { gain: gain * 1.5 });
    source.connect(level).connect(out);
    source.start(audio.currentTime + delayMs / 1000, list[index][0], list[index][1]);
    playing.push(source);
  }
}
function button(label, onClick) { const node = document.createElement("button"); node.textContent = label; node.onclick = onClick; return node; }
function row(title, note, ...controls) {
  const item = document.createElement("li"), head = document.createElement("b"), small = document.createElement("small");
  head.textContent = title + " "; small.textContent = note; head.append(small); item.append(head, ...controls); return item;
}
function show() {
  const words = $("search").value.trim().toLowerCase(), spells = DATA.spells[$("edition").value];
  const found = spells.filter((spell) => [spell.name, spell.key, ...spell.hit.map(([name]) => name)].join(" ").toLowerCase().includes(words));
  $("count").textContent = found.length + " з " + spells.length;
  $("spells").replaceChildren(...found.map((spell) => row(spell.name, spell.hit.length ? "" : "без звуку",
    button("▶ влучання", () => play(spell.hit)),
    ...(spell.miss ? [button("▶ промах", () => play(spell.miss))] : []),
    ...[...new Set(spell.hit.map(([name]) => name))].map((name) => button(name, () => play([[name, 0.7, 0]]))))));
  const used = (clip) => spells.filter((spell) => [...spell.hit, ...(spell.miss ?? [])].some(([name]) => name === clip)).length;
  $("clips").replaceChildren(...Object.keys(DATA.clips).map((name) => row(name, "",
    ...DATA.clips[name].map((_, take) => button("▶ " + (take + 1), () => play([[name, 0.7, 0, take]]))),
    button(String(used(name)), () => { $("search").value = name; show(); scrollTo(0, 0); }))));
}
$("files").replaceChildren(...DATA.files.map(([name, url]) => { const player = document.createElement("audio"); player.controls = true; player.preload = "none"; player.src = url; player.loop = name.startsWith("петля"); return row(name, "", player); }));
$("search").oninput = show; $("edition").onchange = show; $("stop").onclick = stop;
addEventListener("keydown", (event) => event.key === "Escape" && stop());
show();
</script></html>`;

mkdirSync(".shots/sounds", { recursive: true });
writeFileSync(".shots/sounds/index.html", page);
console.log(`.shots/sounds/index.html: ${data.spells.RULES_2014.length} / ${data.spells.RULES_2024.length} заклинань, ${Object.keys(CLIPS).length} кліпів, ${data.files.length} файлів`);
