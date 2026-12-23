"use client";

import { ArrowRight, Lightbulb, LightbulbOff, Sun, SunDim, Sunset, Trash2 } from "lucide-react";
import { memo, useId, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { OBSIDIAN } from "@/styles/palette";
import { cn } from "@/lib/utils";
import type { SceneFog } from "@/rules/game-fog";
import { MAP_VIEW_WIDTH, findViewUnitsPerFoot, toViewPoint, type MapFrame } from "@/rules/game-grid";
import { isDaylight, LIGHT_LIMITS, LIGHT_PRESETS, SUN_PRESETS, SUN_SIDES, type DarkvisionLook, type SceneLighting, type SceneLightView, type SceneSight, type SunKind, type TokenLight } from "@/rules/game-lighting";
import type { ViewPoint } from "@/rules/map-visibility";
import { buildOpenAirPath, findSunShadowDirection } from "@/rules/object-shadow";
import type { GameSessionView } from "@/server/db/game-sessions";
import type { MapHistory } from "./map-history";
import { MapTintRows } from "./MapAtmosphere";
import { CharacterViewButton, DarkvisionLookRows, DarkvisionTint } from "./MapDarkvision";
import { buildConePath, LightGlows, LightLookRows } from "./MapLightLook";
import { MapRaster, type RasterOverlay } from "./MapRaster";
import { FogMask, MapSvg } from "./MapOverlay";
import { HistoryButtons, Segmented, Stepper, ToolPanel } from "./MapToolbar";
import { COUNTER_ZOOM } from "./MapTokenSlot";
import { DELETE_KEYS, useMapKey } from "./use-map-key";
import type { LightPreset, MapLights, TokenLights, TokenLightTarget } from "./use-map-lights";
import type { CharacterView, FadingSight } from "./use-map-sight";
import { LIST_TOUCH_HOLD_MS, useTokenDrag } from "./use-token-drag";

const LIGHTINGS: Array<{ value: SceneLighting; label: string; hint: string }> = [
  { value: "off", label: "Вимкнено", hint: "Мапа як завжди: гравці бачать усе, крім туману." },
  { value: "bright", label: "Яскраве", hint: "Гравці бачать усе, що бачать герої; стіни закривають огляд." },
  { value: "dim", label: "Тьмяне", hint: "Огляд героїв притемнений; темний зір бачить як при яскравому світлі." },
  { value: "dark", label: "Темрява", hint: "Видно лише освітлене, темний зір і клітинку самого героя." },
];
const FEET_STEP = 5;
const DARKVISION_STEP = 30;
/// Маска: білий лишає темряву, сірий — тьмяне світло, чорний — яскраве.
const DIM_SHADE = "#666";
const BRIGHT_SHADE = "#000";
const NO_LIGHT_KEY = "none";

const toPoints = (polygon: ViewPoint[]) => polygon.map((point) => `${point.x},${point.y}`).join(" ");
const SUN_ICONS = { zenith: Sun, low: Sunset } as const satisfies Record<SunKind, typeof Sun>;
const describeFeet = (light: TokenLight) => `${light.brightFeet}/${light.dimFeet} фт`;
const toPercent = (at: { x: number; y: number }) => ({ left: `${at.x * 100}%`, top: `${at.y * 100}%` });

/// Пляма світла: суцільна майже до краю, далі мʼяко гасне; поза радіусом — нічого.
function SoftDisc({ id, at, radius, shade, solidUntil = 0.85 }: { id: string; at: ViewPoint; radius: number; shade: string; solidUntil?: number }) {
  return (
    <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={at.x} cy={at.y} r={radius}>
      <stop offset={0} stopColor={shade} />
      <stop offset={solidUntil} stopColor={shade} />
      <stop offset={1} stopColor={shade} stopOpacity={0} />
    </radialGradient>
  );
}

type Patch = { key: string; polygon: ViewPoint[]; at: ViewPoint; radius: number; shade: string; buildings?: ViewPoint[][] | null };

function PatchShape({ patch, fill }: { patch: Patch; fill: string }) {
  return (
    <>
      <polygon points={toPoints(patch.polygon)} fill={fill} />
      {patch.buildings ? <path d={buildOpenAirPath(patch.buildings)} fillRule="evenodd" fill={fill} /> : null}
    </>
  );
}

/// Спершу тьмяні плями, потім яскраві: сіре не притемнює чуже яскраве.
function collectPatches(sight: SceneSight): Patch[] {
  const darkvisionShade = sight.lighting === "dim" ? BRIGHT_SHADE : DIM_SHADE;
  const dim: Patch[] = [
    ...sight.lights.map((light, index) => ({ key: `light-dim-${index}`, polygon: light.polygon, at: light.at, radius: light.reach, shade: DIM_SHADE, buildings: light.buildings })),
    ...(sight.lighting === "dark" ? sight.eyes.map((eye, index) => ({ key: `eye-cell-${index}`, polygon: eye.polygon, at: eye.at, radius: eye.ownCell, shade: DIM_SHADE })) : []),
  ];
  const bright: Patch[] = sight.lights.map((light, index) => ({ key: `light-bright-${index}`, polygon: light.polygon, at: light.at, radius: light.bright, shade: BRIGHT_SHADE, buildings: light.buildings }));
  const darkvision: Patch[] = sight.eyes.map((eye, index) => ({ key: `eye-darkvision-${index}`, polygon: eye.polygon, at: eye.at, radius: eye.darkvision, shade: darkvisionShade }));
  const ordered = darkvisionShade === DIM_SHADE ? [...dim, ...darkvision, ...bright] : [...dim, ...bright, ...darkvision];
  return ordered.filter((patch) => patch.radius > 0);
}

/// Темрява поверх мапи. Гравцю — непрозора, майстрові — вуаль, як у тумані.
export const MapSightLayer = memo(function MapSightLayer({ sight, isVeil, className }: { sight: SceneSight; isVeil: boolean; className?: string }) {
  const id = useId();
  const findUrl = (name: string) => `url(#${CSS.escape(`${id}${name}`)})`;
  const height = MAP_VIEW_WIDTH / sight.aspect;
  const patches = collectPatches(sight);
  return (
    <>
      <MapSvg aspect={sight.aspect} className={className}><LightGlows sight={sight} idPrefix={id} /></MapSvg>
      <MapRaster aspect={sight.aspect} className={className}>
      <defs>
        <clipPath id={`${id}eyes`}>
          {sight.eyes.map((eye, index) => <polygon key={index} points={toPoints(eye.polygon)} />)}
        </clipPath>
        {patches.map((patch) => <SoftDisc key={patch.key} id={`${id}${patch.key}`} at={patch.at} radius={patch.radius} shade={patch.shade} />)}
        <mask id={`${id}mask`} maskUnits="userSpaceOnUse" x={0} y={0} width={MAP_VIEW_WIDTH} height={height}>
          <rect width={MAP_VIEW_WIDTH} height={height} fill="white" />
          <g clipPath={findUrl("eyes")}>
            {sight.lighting === "dark" ? null : <rect width={MAP_VIEW_WIDTH} height={height} fill={sight.lighting === "bright" ? BRIGHT_SHADE : DIM_SHADE} />}
            {sight.lighting === "bright" ? null : patches.map((patch) => <PatchShape key={patch.key} patch={patch} fill={findUrl(patch.key)} />)}
          </g>
        </mask>
      </defs>
      <rect width={MAP_VIEW_WIDTH} height={height} mask={findUrl("mask")} fill={OBSIDIAN[950]} fillOpacity={isVeil ? 0.55 : 1} />
      </MapRaster>
    </>
  );
});

/// Мапа гравця, вже обрізана туманом і темрявою в тому самому малюнку. Окремий шар темряви браузер може не встигнути
/// домалювати при швидкому зумі великої мапи — тоді під ним відкрилася б уся мапа; тут без маски немає й мапи.
export const MapSeenImage = memo(function MapSeenImage({ src, aspect, fog, sight, overlay, seenMaskRef }: { src: string; aspect: number; fog: SceneFog | null; sight: SceneSight | null; overlay: RasterOverlay | null; seenMaskRef: RefObject<HTMLCanvasElement | null> }) {
  const id = useId();
  const findUrl = (name: string) => `url(#${CSS.escape(`${id}${name}`)})`;
  const height = MAP_VIEW_WIDTH / aspect;
  const image = <rect width={MAP_VIEW_WIDTH} height={height} fill="white" mask={sight ? findUrl("sight") : undefined} />;
  return (
    <MapRaster key={src} aspect={aspect} mapSrc={src} overlay={overlay} seenMaskRef={seenMaskRef}>
      <defs>
        {sight ? <SeenMask id={`${id}sight`} sight={sight} /> : null}
        {fog ? (
          <>
            <FogMask id={`${id}fog`} fog={fog} aspect={aspect} isVeil={false} />
            <mask id={`${id}clear`} maskUnits="userSpaceOnUse" x={0} y={0} width={MAP_VIEW_WIDTH} height={height}>
              <rect width={MAP_VIEW_WIDTH} height={height} fill="white" />
              <rect width={MAP_VIEW_WIDTH} height={height} fill="black" mask={findUrl("fog")} />
            </mask>
          </>
        ) : null}
      </defs>
      {fog ? <g mask={findUrl("clear")}>{image}</g> : image}
    </MapRaster>
  );
});

/// Біле — те, що герої бачать хоч трохи: лише там мапа взагалі є.
function SeenMask({ id, sight }: { id: string; sight: SceneSight }) {
  const height = MAP_VIEW_WIDTH / sight.aspect;
  const patches = sight.lighting === "dark" ? collectPatches(sight) : [];
  const findUrl = (name: string) => `url(#${CSS.escape(`${id}${name}`)})`;
  return (
    <>
      <clipPath id={`${id}eyes`}>
        {sight.eyes.map((eye, index) => <polygon key={index} points={toPoints(eye.polygon)} />)}
      </clipPath>
      {patches.map((patch) => <SoftDisc key={patch.key} id={`${id}${patch.key}`} at={patch.at} radius={patch.radius} shade="white" solidUntil={0.999} />)}
      <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={MAP_VIEW_WIDTH} height={height}>
        <g clipPath={findUrl("eyes")}>
          {sight.lighting === "dark" ? patches.map((patch) => <PatchShape key={patch.key} patch={patch} fill={findUrl(patch.key)} />) : <rect width={MAP_VIEW_WIDTH} height={height} fill="white" />}
        </g>
      </mask>
    </>
  );
}

/// Гравцю темрява лягає між істотами й героями, як туман; стара картина ще гасне зверху.
export function MapSight({ sight, fading, isVeil, darkvisionLook }: { sight: SceneSight; fading: FadingSight; isVeil: boolean; darkvisionLook: DarkvisionLook }) {
  const layer = isVeil ? undefined : "z-20";
  return (
    <>
      {isVeil ? null : <DarkvisionTint sight={sight} look={darkvisionLook} className={layer} />}
      <MapSightLayer sight={sight} isVeil={isVeil} className={layer} />
      {fading.fading ? (
        <div className={cn("map-sight-fade pointer-events-none absolute inset-0", layer)} onAnimationEnd={fading.clearFading}>
          <MapSightLayer sight={fading.fading} isVeil={isVeil} />
        </div>
      ) : null}
    </>
  );
}

/// Дивимось на місце під пальцем, а не збережене: світло стає денним, щойно його витягли за край.
const isShownAsDaylight = (light: SceneLightView, lights: MapLights) => isDaylight({ ...light, at: lights.findShownAt(light) });
const findSunName = (sun: SunKind) => SUN_PRESETS.find((preset) => preset.sun === sun)?.name ?? "Сонце";
const describeLight = (light: SceneLightView) => (light.sun ? findSunName(light.sun) : `Джерело світла ${describeFeet(light)}`);

/// Джерела сцени під інструментом «Світло»: дотик вибирає, перетягування пересуває; кола показують яскраве й тьмяне.
export function MapLightMarkers({ lights, frame, aspect }: { lights: MapLights; frame: MapFrame | null; aspect: number }) {
  const perFoot = frame ? findViewUnitsPerFoot(frame) : 0;
  return (
    <div className="pointer-events-none absolute inset-0 z-[39]">
      {perFoot ? (
        <MapSvg aspect={aspect} className="overflow-hidden">
          {lights.shown.map((light) => {
            if (isShownAsDaylight(light, lights)) return null;
            const at = toViewPoint(lights.findShownAt(light), aspect);
            const stroke = light.isOn ? "stroke-amber-200" : "stroke-slate-400";
            const isCone = light.look.coneDegrees < LIGHT_LIMITS.cone.max;
            const drawReach = (radius: number, look: { strokeWidth: number; strokeDasharray?: string }) => (isCone ? <path d={buildConePath(at, radius, light.look)} vectorEffect="non-scaling-stroke" className={stroke} {...look} /> : <circle cx={at.x} cy={at.y} r={radius} vectorEffect="non-scaling-stroke" className={stroke} {...look} />);
            return (
              <g key={light.id} fill="none" vectorEffect="non-scaling-stroke" strokeDasharray={light.isOn ? undefined : "4 4"}>
                {light.brightFeet ? drawReach(light.brightFeet * perFoot, { strokeWidth: 1.5 }) : null}
                {drawReach((light.brightFeet + light.dimFeet) * perFoot, { strokeWidth: 1, strokeDasharray: "2 4" })}
              </g>
            );
          })}
        </MapSvg>
      ) : null}
      {lights.shown.map((light) => {
        const Icon = light.sun ? (light.isOn ? SUN_ICONS[light.sun] : SunDim) : light.isOn ? Lightbulb : LightbulbOff;
        const isChosen = lights.chosen?.id === light.id;
        return (
          <button
            key={light.id}
            type="button"
            data-map-control
            aria-label={`${describeLight(light)}${light.isOn ? "" : ", згасле"}. Дотик — вибрати, тягніть — пересунути`}
            aria-pressed={isChosen}
            className={cn("pointer-events-auto absolute grid h-11 w-11 touch-none place-items-center rounded-full", lights.ghostId === light.id && "opacity-70")}
            style={{ ...toPercent(lights.findShownAt(light)), transform: `translate(-50%, -50%) ${COUNTER_ZOOM}` }}
            {...lights.bindLight(light.id)}
          >
            <span aria-hidden className={cn("grid h-7 w-7 place-items-center rounded-full border shadow-lg shadow-black/60", light.isOn ? "border-amber-200 bg-amber-950/90 text-amber-100" : "border-slate-400 bg-slate-950/90 text-slate-300", isChosen && "ring-2 ring-arcane-200")}>
              <Icon className="h-4 w-4" />
            </span>
          </button>
        );
      })}
    </div>
  );
}

const DAYLIGHT_HINT = "Освітлює всю мапу. У будівлі потрапляє лише крізь вікна й відчинені двері. Тіні падають у протилежний бік.";

/// Значок сонця стоїть за краєм мапи й часто поза екраном, тож сторону вибирають тут.
function SunSidePicker({ light, onChange }: { light: SceneLightView; onChange: (at: SceneLightView["at"]) => void }) {
  const shown = findSunShadowDirection(light.at);
  const sides = SUN_SIDES.map(({ at, label }) => {
    const { x, y } = findSunShadowDirection(at);
    const isChosen = Math.hypot(x - shown.x, y - shown.y) < 0.01;
    return (
      <button key={label} type="button" role="radio" aria-checked={isChosen} aria-label={label} title={label} onClick={() => onChange(at)} className={cn("grid h-11 w-11 place-items-center rounded-lg hover:bg-white/10", isChosen ? "bg-white/15 text-amber-200" : "text-slate-400")}>
        <ArrowRight className="h-4 w-4" style={{ rotate: `${Math.atan2(y, x)}rad` }} aria-hidden />
      </button>
    );
  });
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-slate-300">Звідки світить</span>
      <div role="radiogroup" aria-label="Звідки світить" className="grid shrink-0 grid-cols-3 rounded-xl border border-white/10 p-0.5">
        {sides.slice(0, 4)}
        <span aria-hidden className="m-2 rounded border border-white/15" />
        {sides.slice(4)}
      </div>
    </div>
  );
}

type LightPanelProps = { view: GameSessionView; lights: MapLights; hasGrid: boolean; characterView: CharacterView; history: MapHistory; onClose: () => void };

/// Існує, лише поки джерело вибране, тож клавіша не чіпає нічого іншого.
function RemoveLightButton({ onRemove }: { onRemove: () => void }) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  useMapKey(DELETE_KEYS, onRemove, buttonRef);
  return <Button ref={buttonRef} type="button" variant="outline" onClick={onRemove} className="h-11 gap-2 text-rose-200"><Trash2 className="h-4 w-4" aria-hidden />Видалити</Button>;
}

export function LightPanel({ view, lights, hasGrid, characterView, history, onClose }: LightPanelProps) {
  const chosen = lights.chosen;
  const isChosenDaylight = chosen !== null && isShownAsDaylight(chosen, lights);
  const hint = LIGHTINGS.find((option) => option.value === lights.lighting)?.hint;
  return (
    <ToolPanel title="Світло" onClose={onClose} aside={<HistoryButtons history={history} />}>
      <Segmented label="Освітлення сцени" value={lights.lighting} options={LIGHTINGS} onChange={lights.setLighting} isTwoRows />
      <p className="text-sm leading-snug text-slate-400">{hint}</p>
      {chosen ? (
        <div className="space-y-2 border-t border-white/10 pt-2">
          {chosen.sun ? <h3 className="text-sm font-medium text-slate-200">{findSunName(chosen.sun)}</h3> : null}
          {isChosenDaylight ? <p className="text-sm leading-snug text-slate-400">{DAYLIGHT_HINT}</p> : null}
          {chosen.sun ? <SunSidePicker light={chosen} onChange={(at) => lights.change(chosen.id, { ...chosen, at })} /> : (
            <>
              <Stepper label="Яскраве" value={`${chosen.brightFeet} фт`} onStep={(direction) => lights.change(chosen.id, { ...chosen, brightFeet: chosen.brightFeet + direction * FEET_STEP })} canDecrease={chosen.brightFeet > 0} canIncrease={chosen.brightFeet < LIGHT_LIMITS.feet} />
              <Stepper label="Тьмяне понад нього" value={`${chosen.dimFeet} фт`} onStep={(direction) => lights.change(chosen.id, { ...chosen, dimFeet: chosen.dimFeet + direction * FEET_STEP })} canDecrease={chosen.dimFeet > 0} canIncrease={chosen.dimFeet < LIGHT_LIMITS.feet} />
            </>
          )}
          <LightLookRows look={chosen.look} hasCone={!isChosenDaylight} onChange={(look) => lights.change(chosen.id, { ...chosen, look })} />
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm text-slate-300">
            Горить
            <Switch checked={chosen.isOn} onCheckedChange={(isOn) => lights.change(chosen.id, { ...chosen, isOn })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <RemoveLightButton onRemove={() => lights.remove(chosen.id)} />
            <Button type="button" variant="ghost" onClick={() => lights.choose(null)} className="h-11 text-slate-300">Готово</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2 border-t border-white/10 pt-2">
          <p className="text-sm leading-snug text-slate-400">{hasGrid ? (lights.isFull ? `На сцені вже ${LIGHT_LIMITS.perScene} джерел — приберіть зайві.` : "Перетягніть джерело на мапу або натисніть, щоб поставити його в центр. Джерело за краєм мапи світить на неї всю. На сенсорному екрані спершу затисніть джерело.") : "Спершу підженіть сітку — світло міряється футами. Сонце можна ставити й без неї."}</p>
          <LightPresetPicker lights={lights} hasGrid={hasGrid} />
        </div>
      )}
      <MapTintRows view={view} />
      {lights.lighting === "dark" ? <DarkvisionLookRows look={lights.darkvisionLook} onChange={lights.setDarkvisionLook} /> : null}
      <div className="border-t border-white/10 pt-2">
        <CharacterViewButton characterView={characterView} />
      </div>
    </ToolPanel>
  );
}

function LightPresetPicker({ lights, hasGrid }: { lights: MapLights; hasGrid: boolean }) {
  const isDisabled = (preset: LightPreset) => lights.isFull || (!hasGrid && !preset.sun);
  const { bindToken, ghost } = useTokenDrag<LightPreset>(
    (preset, point) => { if (!isDisabled(preset)) void lights.placePreset(preset, point); },
    lights.canDropPreset,
    (preset) => { if (!isDisabled(preset)) void lights.placePreset(preset); },
    LIST_TOUCH_HOLD_MS,
  );
  return (
    <div className="grid grid-cols-2 gap-2">
      {[...SUN_PRESETS, ...LIGHT_PRESETS].map((preset) => {
        const Icon = preset.sun ? SUN_ICONS[preset.sun] : null;
        return (
          <Button key={preset.key} type="button" variant="outline" disabled={isDisabled(preset)} onClick={(event) => { if (event.detail === 0) void lights.placePreset(preset); }} {...bindToken(preset)} className="h-auto min-h-11 cursor-grab select-none flex-col items-start gap-0 px-3 py-1.5 text-left [-webkit-touch-callout:none] active:cursor-grabbing">
            <span className="flex w-full items-center gap-1.5">{Icon ? <Icon className="h-4 w-4 shrink-0 text-amber-200" aria-hidden /> : null}<span className="min-w-0 truncate">{preset.name}</span></span>
            <span className="text-xs tabular-nums text-slate-400">{preset.sun ? "На всю мапу" : describeFeet(preset)}</span>
          </Button>
        );
      })}
      {ghost ? createPortal(
        <span aria-hidden className={cn("pointer-events-none fixed z-[10000] grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-amber-200 bg-amber-950 text-amber-100 shadow-lg shadow-black/60", !ghost.isOverTarget && "opacity-50")} style={{ left: ghost.clientX, top: ghost.clientY }}>
          <Lightbulb className="h-5 w-5" />
        </span>,
        document.body,
      ) : null}
    </div>
  );
}

const findPresetKey = (light: TokenLight) => (light.brightFeet + light.dimFeet === 0 ? NO_LIGHT_KEY : (LIGHT_PRESETS.find((preset) => preset.brightFeet === light.brightFeet && preset.dimFeet === light.dimFeet)?.key ?? `custom`));

/// Рядки в панелі вибраного токена, поки на сцені ввімкнено освітлення.
export function TokenLightRows({ target, tokenLights, characterView }: { target: TokenLightTarget; tokenLights: TokenLights; characterView: CharacterView | null }) {
  const light = tokenLights.findLight(target);
  const presetKey = findPresetKey(light);
  const choose = (key: string) => {
    const preset = LIGHT_PRESETS.find((candidate) => candidate.key === key);
    tokenLights.setLight(target, preset ? { brightFeet: preset.brightFeet, dimFeet: preset.dimFeet } : { brightFeet: 0, dimFeet: 0 }, key);
  };
  const member = target.kind === "hero" ? target.member : null;
  const darkvision = member ? tokenLights.findDarkvision(member) : 0;
  return (
    <div className="space-y-2 border-t border-white/10 pt-2">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-sm text-slate-300">Світло</span>
        <Select value={presetKey} onValueChange={choose}>
          <SelectTrigger aria-label="Світло, яке несе токен" className="h-11 w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_LIGHT_KEY}>Немає</SelectItem>
            {presetKey === "custom" ? <SelectItem value="custom" disabled>{`Своє: ${describeFeet(light)}`}</SelectItem> : null}
            {LIGHT_PRESETS.map((preset) => <SelectItem key={preset.key} value={preset.key}>{`${preset.name} · ${describeFeet(preset)}`}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {member && characterView ? (
        <>
          <CharacterViewButton characterView={characterView} />
          <Stepper label="Темний зір" value={`${darkvision} фт`} onStep={(direction) => tokenLights.sendDarkvision(member, Math.max(0, darkvision + direction * DARKVISION_STEP))} canDecrease={darkvision > 0} canIncrease={darkvision + DARKVISION_STEP <= LIGHT_LIMITS.feet} />
          <Button type="button" variant="ghost" onClick={() => tokenLights.sendDarkvision(member, null)} className="h-11 w-full text-slate-300">Темний зір як у листі героя</Button>
        </>
      ) : null}
    </div>
  );
}
