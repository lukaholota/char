import { Frustum, Group, Plane, PointLight, ShaderChunk, Vector3, type MeshDistanceMaterial, type Object3D, type WebGLCubeRenderTarget } from "three";
import { isLightOn, type LightNode, type LightStyle, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { listLightSources } from "@/rules/world3d/pool-glows";
import { findOwnLights } from "@/rules/world3d/prop-lights";
import { findOwnShare, isCutAway, pickSpread, pickWallLayers, probeLamp, rateProbe, type FindClear, type FindHolder, type LampView, type Probe } from "./lamp-choice";
import { findGlowTint, isFlame } from "./exposure";
import { hashText } from "./mesh-writer";
import { buildShadowMap } from "./shadow-map";
import type { StillShadows } from "./still-shadows";
import { createSpareFlames } from "./world-material";

type Lamp = { id: string; at: Vector3; color: readonly [number, number, number]; power: number; reach: number; flame: number; layer: number; style: LightStyle; softness: number; flicker: number; seed: number };
type Beam = Probe & { lampId: string; seen: number };
type Spare = { lamp: Lamp; share: number };
type Slot = { light: PointLight; lamp: Lamp | null; share: number; staleSides: number; turningSides: number; drawnSides: number; store: ShadowMap | null; knownSides: number };
type ShadowMap = WebGLCubeRenderTarget;
type Body = { radius: number; figure: { height: number } };

const FLICKERS = { hearth: 0.2, torch: 0.17, candle: 0.1, lantern: 0.045, crystal: 0, bare: 0 } as const;
/// Канделам вузла відповідає ця сила в сцені; пологе згасання не випалює стіну біля самого вогню.
const POWER_SCALE = 0.27;
const DECAY = 1.35;
/// Полумʼя — не точка: ближче ніж за цю відстань у метрах світло майже не сильнішає. Біля багаття сидять, тож там вона найбільша, а свічка й ліхтар кладуть яскраву пляму на стіну поруч.
const CAMPFIRE_METERS = 2.63;
const FIRE_METERS = 1.2;
const FLAME_METERS: Partial<Record<LightStyle, number>> = { lantern: 0.35, torch: 0.35, candle: 0.35 };
/// Спад у всіх ламп один, тож поле decay несе в шейдер розмір полумʼя, а кожні повні 8 — номер шару стін (world-material.ts). Правимо спільний розрахунок three, бо його читають і стіни, і герої, і істоти.
ShaderChunk.lights_pars_begin = ShaderChunk.lights_pars_begin.replace("pow( lightDistance, decayExponent )", `pow( pow4( lightDistance ) + pow4( mod( decayExponent, 8. ) ), ${(DECAY / 4).toFixed(4)} )`);
/// Світло тягнеться трохи далі, ніж написано у вузлі, щоб край плями згасав мʼяко.
export const LAMP_SPREAD = 1.25;
/// Зайняте місце віддаємо лише помітно важливішому: на межі двох ліхтарів вибір не стрибає туди й назад.
const KEEP = 4;
/// Частка світла зростає й спадає з цією швидкістю за секунду.
const FADE = 2.2;
/// Стіну такій лампі показує власна тінь, а не обʼєм.
const SHADOWED_LAYER = 3;
/// Погляд до плям ліхтарів — сотні променів крізь світ: за кадр оцінюємо кілька плям, а коло проходимо щонайбільше за пів секунди.
const RATE_FRAMES = 30;
/// Камера, що за кадр опинилася далі, — в іншому місці: старого світла там не видно, тож плавно змінювати його нема для кого.
const CUT_METERS = 5;

/// Свічки по всьому колу люстри розмивають тінь: з однієї точки під столом лежала б різка чорна рамка.
const SHADOW_SOFTNESS = 2.2;
/// Вогнище — широка пляма жару, а не точка: з мʼяким краєм тінь ковадла не ріже підлогу клином.
const HEARTH_SOFTNESS = 9;
/// Точки, де рухаються лопаті й шпиці колеса радіусом 1: з обох боків, край і середина. Вісь сюди не входить: кругла, вона й обертаючись кидає ту саму тінь.
const RIM = [1, 0.55].flatMap((reach) => [-0.19, 0.19].flatMap((x) => Array.from({ length: 24 }, (_, part) => new Vector3(x, Math.sin((part / 12) * Math.PI) * reach, Math.cos((part / 12) * Math.PI) * reach))));
/// Карта ліхтаря — куб: по біту на бік, у порядку three (+x, −x, +y, −y, +z, −z).
const ALL_SIDES = 63;
/// Наскільки метрів рука, зброя чи крило виходять за тіло.
const LIMB_REACH = 0.8;
const NOTHING = new Frustum(...Array.from({ length: 6 }, () => new Plane(undefined, -Infinity)));
const WIDE_SOFTNESS: Partial<Record<string, number>> = { chandelier: 16 };

/// Камін, жаровня й багаття — одного виду: відрізняє їх лише предмет, у якому горить вогонь.
const mapLampProps = (nodes: readonly WorldNode[], lights: readonly LightNode[]) => new Map(nodes.flatMap((node) => (node.kind === "prop" ? findOwnLights(node, lights).map(({ id }) => [id, node.model] as const) : [])));
const findFlameMeters = (style: LightStyle, prop?: string) => (prop === "campfire" ? CAMPFIRE_METERS : (FLAME_METERS[style] ?? FIRE_METERS));

/// Стале число точкових світел: ті, чиє світло найпомітніше в кадрі, світять по-справжньому, решта — відблиском у обʼємі.
export class Lamps {
  readonly root = new Group();
  private readonly slots: Slot[];
  private spares: Spare[] = [];
  private lamps: Lamp[] = [];
  private turn = 0;
  private findClear: FindClear | null = null;
  private litWheels = new Map<string, boolean>();
  private beams: Beam[] = [];
  private rated = 0;
  private readonly lastEye = new Vector3(Infinity, 0, 0);
  private readonly lastAim = new Vector3(Infinity, 0, 0);
  /// Скільком лампам дозволено світити. Світел у сцені стільки ж: їхнє число вшите в шейдери, а погашена майже нічого не коштує.
  limit: number;

  constructor(count: number, private readonly hasShadows: boolean, private readonly spareLimit = 0, private readonly shared = createSpareFlames(), private readonly still?: StillShadows) {
    this.limit = count;
    this.slots = Array.from({ length: count }, () => {
      const light = new PointLight(0xffffff, 0, 10, FIRE_METERS);
      light.castShadow = hasShadows;
      light.shadow.mapSize.set(512, 512);
      light.shadow.camera.near = 0.32;
      light.shadow.bias = -0.004;
      light.shadow.normalBias = 0.03;
      light.shadow.radius = SHADOW_SOFTNESS;
      light.shadow.autoUpdate = false;
      this.root.add(light);
      const slot: Slot = { light, lamp: null, share: 0, staleSides: 0, turningSides: 0, drawnSides: 0, store: null, knownSides: 0 };
      drawStaleSides(slot, still);
      return slot;
    });
  }

  get hasLit() {
    return this.lamps.length > 0;
  }

  show(nodes: readonly WorldNode[], runtime: WorldRuntime) {
    this.forgetWalls(null);
    const sources = listLightSources(nodes);
    const lights = sources.filter((node) => isLightOn(node, runtime));
    const props = mapLampProps(nodes, lights);
    const layers = pickWallLayers(sources);
    this.lamps = lights.map((node) => ({
      id: node.id, at: new Vector3(node.at[0] / 1000, node.at[1] / 1000, node.at[2] / 1000), color: findGlowTint(node), power: node.power * POWER_SCALE, reach: (node.reach / 1000) * LAMP_SPREAD, flame: findFlameMeters(node.style, props.get(node.id)), layer: layers.get(node.id)!, style: node.style, softness: WIDE_SOFTNESS[props.get(node.id) ?? ""] ?? (node.style === "hearth" ? HEARTH_SOFTNESS : SHADOW_SOFTNESS), flicker: FLICKERS[node.style], seed: hashText(node.id) % 100,
    }));
    this.aim((lamp) => {
      const known = this.beams.filter(({ lampId }) => lampId === lamp.id);
      return known.length ? known : [{ at: lamp.at, open: lamp.at, worth: lamp.power, holder: lamp.id }];
    });
    this.refreshShadows();
  }

  /// Коли відомо, де стіни, знаємо й плями, які ліхтар справді кладе.
  survey(findClear: FindClear, findHolder?: FindHolder) {
    this.forgetWalls(findClear);
    this.aim((lamp) => probeLamp(lamp, findClear, findHolder));
  }

  private aim(findProbes: (lamp: Lamp) => Probe[]) {
    this.beams = this.lamps.flatMap((lamp) => findProbes(lamp).map((probe) => ({ ...probe, lampId: lamp.id, seen: 0 })));
    this.rated = 0;
  }

  refreshShadows(near?: Vector3) {
    if (!this.hasShadows) return;
    for (const slot of this.slots) if (slot.lamp && (!near || near.distanceTo(slot.lamp.at) < slot.lamp.reach)) Object.assign(slot, { staleSides: ALL_SIDES, knownSides: 0 });
  }

  /// Ворухнулося одне тіло: перемальовуємо лише ті боки карт, куди воно потрапляє.
  refreshAround(spot: Vector3, body: Body) {
    this.queueSides("staleSides", (lamp) => findTouchedSides(lamp, spot, body));
  }

  /// Колесо крутиться без упину: воно чекає, доки намалюють тих, хто йде, а лампи за стіною його тіні не мають.
  refreshTurning(wheel: Object3D, radius: number) {
    const body = { radius, figure: { height: radius * 2 } };
    this.queueSides("turningSides", (lamp) => (this.isWheelLit(lamp, wheel, radius) ? findTouchedSides(lamp, wheel.position, body) : 0));
  }

  private isWheelLit({ id, at }: Lamp, wheel: Object3D, radius: number): boolean {
    const { findClear, litWheels } = this;
    if (!findClear) return true;
    const key = `${id} ${wheel.uuid}`;
    if (!litWheels.has(key)) {
      wheel.updateMatrixWorld();
      litWheels.set(key, RIM.some((point) => {
        const spot = wheel.localToWorld(new Vector3(point.x, point.y + 1, point.z).multiplyScalar(radius));
        return findClear(at, spot) > at.distanceTo(spot) - 0.01;
      }));
    }
    return litWheels.get(key)!;
  }

  /// Стіни змінилися: доки нових не знаємо, кожна лампа може світити на колесо.
  private forgetWalls(findClear: FindClear | null) {
    this.findClear = findClear;
    this.litWheels.clear();
  }

  private queueSides(queue: "staleSides" | "turningSides", findSides: (lamp: Lamp) => number) {
    if (!this.hasShadows) return;
    for (const slot of this.slots) {
      const sides = slot.lamp && findSides(slot.lamp);
      if (!sides) continue;
      slot[queue] |= sides;
      /// Памʼять під світ без рухомих беремо лише там, де справді щось рухається.
      if (this.still) slot.store ??= buildCubeMap(slot);
    }
  }

  update(view: LampView, seconds: number, time: number, findStrength: (at: Vector3) => number) {
    this.still?.startAfresh();
    /// Обертання носить око по колу, а погляд з очей героя — точку перед ним. Стрибок в інше місце зсуває обидва.
    const aim = view.target ?? view.camera.position;
    const isCut = this.lastEye.distanceTo(view.camera.position) > CUT_METERS && this.lastAim.distanceTo(aim) > CUT_METERS;
    this.lastEye.copy(view.camera.position);
    this.lastAim.copy(aim);
    if (isCut) this.rated = 0;
    const lit = new Set(this.slots.map(({ lamp }) => lamp?.id));
    const held: typeof lit = isCut ? new Set() : lit;
    this.rateSome(view, held);
    const wished = this.choose(view, findStrength, held);
    const chosen = wished.slice(0, this.limit);
    const waiting = chosen.filter(({ id }) => !lit.has(id));
    for (const slot of this.slots) {
      const wanted = slot.lamp && chosen.find(({ id }) => id === slot.lamp!.id);
      slot.share = this.root.visible ? Math.min(1, Math.max(0, slot.share + (wanted ? seconds : -seconds) * FADE)) : 0;
      if (wanted && wanted !== slot.lamp) this.place(slot, wanted);
      if (!wanted && (isCut || slot.share <= 0)) {
        this.place(slot, waiting.shift() ?? null);
        /// З тінями розгоряємося з нуля: доки карта тіней стара, світло пройшло б крізь стіни.
        slot.share = isCut && slot.lamp && !this.hasShadows && this.root.visible ? 1 : 0;
      }
      const { lamp, light, share } = slot;
      if (!lamp) { light.intensity = 0; continue; }
      /// Квадрат частки: оку згасання здається рівномірним, без ривка на початку розгоряння.
      light.intensity = findPower(lamp, time) * findStrength(lamp.at) * share * share;
    }
    this.fadeSpares(wished, isCut ? 1 : seconds * FADE);
    this.showSpares(time, findStrength);
    this.refreshOneShadow();
  }

  /// Полумʼя, яке видно, ніколи не лишається без плями: не вистачило місця — світить запасна.
  private fadeSpares(wished: readonly Lamp[], step: number) {
    const known = new Map(this.spares.map(({ lamp, share }) => [lamp.id, share]));
    const lit = wished.filter(({ style }) => isFlame(style)).map((lamp) => ({ lamp, share: Math.min(1, (known.get(lamp.id) ?? 0) + step) }));
    const fading = this.spares.filter(({ lamp }) => !lit.some((spare) => spare.lamp.id === lamp.id)).map(({ lamp, share }) => ({ lamp, share: share - step }));
    this.spares = [...lit, ...fading.filter(({ share }) => share > 0)];
  }

  /// Запасна пляма поступається рівно тим, що вже дає справжнє світло: підміну одного другим не видно.
  private showSpares(time: number, findStrength: (at: Vector3) => number) {
    const taken = new Map(this.slots.map(({ lamp, share }) => [lamp?.id, share * share]));
    const dim = this.spares.map((spare) => ({ spare, lamp: spare.lamp, power: findPower(spare.lamp, time) * findStrength(spare.lamp.at) * spare.share ** 2 * (1 - (taken.get(spare.lamp.id) ?? 0)) })).filter(({ power }) => power > 0.001);
    /// Кому не вистачило й запасної, згодом розгоряється з нуля, а не спалахує.
    for (const { spare } of dim.splice(this.spareLimit)) spare.share = 0;
    this.shared.uSpareCount.value = dim.length;
    dim.forEach(({ lamp: { at, reach, color, flame, layer }, power }, index) => {
      this.shared.uSpareFlames.value[index * 2].set(at.x, at.y, at.z, reach);
      this.shared.uSpareFlames.value[index * 2 + 1].set(color[0] * power, color[1] * power, color[2] * power, flame + layer * 8);
    });
  }

  private rateSome(view: LampView, held: ReadonlySet<string | undefined>) {
    const { beams } = this;
    const count = this.rated ? Math.ceil(beams.length / RATE_FRAMES) : beams.length;
    for (let turn = 0; turn < count; turn += 1) {
      const beam = beams[this.rated++ % beams.length];
      beam.seen = rateProbe(beam, view, held.has(beam.lampId));
    }
  }

  /// Перші limit ламп дістають місця, решта — запасні плями.
  private choose(view: LampView, findStrength: (at: Vector3) => number, held: ReadonlySet<string | undefined>): Lamp[] {
    const worths = new Map<string, number>();
    for (const { lampId, seen } of this.beams) worths.set(lampId, (worths.get(lampId) ?? 0) + seen);
    const burning = this.slots.flatMap(({ lamp }) => (lamp && held.has(lamp.id) ? [lamp.at] : []));
    const findClaim = ({ id, at }: Lamp) => {
      const worth = (worths.get(id) ?? 0) * findStrength(at);
      if (held.has(id)) return worth * KEEP + Number.MIN_VALUE;
      /// Сусідка запаленої лампи її не витісняє: світло майже те саме, а заміну видно.
      return worth * Math.min(1, ...burning.map((other) => findOwnShare(at, other)));
    };
    /// Вільне місце теж не для лампи зі схованого поверху: без тіней вона світила б крізь перекриття.
    const isUseless = ({ id, at }: Lamp) => !worths.get(id) && isCutAway(at, id, view);
    const ranked = pickSpread(this.lamps.filter((lamp) => !isUseless(lamp)), this.lamps.length, findClaim);
    const dim = ranked.slice(this.limit).filter(({ id, style }) => isFlame(style) && worths.get(id));
    return [...ranked.slice(0, this.limit), ...dim.slice(0, this.spareLimit)];
  }

  /// Тінь одного ліхтаря — до шести проходів усієї сцени, тож за кадр оновлюється лише один, по черзі.
  private refreshOneShadow() {
    if (!this.root.visible) return;
    const order = this.slots.map((_, index) => (this.turn + index) % this.slots.length);
    const at = order.find((index) => this.slots[index].staleSides) ?? order.find((index) => this.slots[index].turningSides);
    if (at === undefined) return;
    const slot = this.slots[at];
    const { shadow } = slot.light;
    /// Кадр могли не намалювати: тоді боки, що чекали, лишаються в черзі.
    slot.drawnSides = slot.staleSides | slot.turningSides | (shadow.needsUpdate ? slot.drawnSides : 0);
    slot.staleSides = slot.turningSides = 0;
    /// Карта зʼявляється разом із першим малюванням: порожня, але вже привʼязана, вона ламає кожен виклик малювання.
    shadow.map ??= buildCubeMap(slot);
    shadow.needsUpdate = true;
    this.turn = at + 1;
  }

  dispose() {
    this.slots.forEach(({ light, store }) => { light.dispose(); store?.dispose(); });
    this.root.removeFromParent();
  }

  private place(slot: Slot, lamp: Lamp | null) {
    slot.lamp = lamp;
    if (!lamp) return;
    slot.light.position.copy(lamp.at);
    slot.light.color.setRGB(...lamp.color);
    slot.light.distance = lamp.reach;
    slot.light.decay = lamp.flame + (this.hasShadows ? SHADOWED_LAYER : lamp.layer) * 8;
    slot.light.shadow.radius = lamp.softness;
    slot.light.shadow.camera.far = lamp.reach;
    slot.light.shadow.camera.updateProjectionMatrix();
    Object.assign(slot, { staleSides: this.hasShadows ? ALL_SIDES : 0, knownSides: 0 });
  }
}

const buildCubeMap = ({ light: { shadow } }: Slot) => buildShadowMap(shadow.mapSize.x, true) as ShadowMap;

/// Решту боків three не чистить і нічого в них не малює. У боках, де світ уже відомий, малює лише рухомих поверх нього.
function drawStaleSides(slot: Slot, still?: StillShadows) {
  const { shadow } = slot.light;
  const isDrawn = (side = 0) => (slot.drawnSides & (1 << side)) > 0;
  shadow.getCamera = (side) => {
    const map = shadow.map!;
    map.scissorTest = !isDrawn(side);
    map.scissor.set(0, 0, map.scissorTest ? 0 : map.width, map.scissorTest ? 0 : map.height);
    return shadow.camera;
  };
  const getFrustum = shadow.getFrustum.bind(shadow) as () => Frustum;
  /// Сюди three заходить між очищенням боку й малюванням у нього.
  shadow.getFrustum = (side = 0) => {
    still?.startAfresh();
    if (!isDrawn(side)) {
      still?.hideWorld();
      return NOTHING;
    }
    const { store } = slot;
    const frustum = getFrustum();
    if (still && store) putStillWorld(still, slot, store, side, frustum);
    return frustum;
  };
}

function putStillWorld(still: StillShadows, slot: Slot, store: ShadowMap, side: number, frustum: Frustum) {
  const map = slot.light.shadow.map as ShadowMap;
  if (slot.knownSides & (1 << side)) {
    still.copy(store, map, side, map);
    still.hideWorld();
  } else still.onWorldDrawn(frustum, () => {
    still.copy(map, store, side, map);
    slot.knownSides |= 1 << side;
  });
}

/// Бік бачить усе, що зміщене від вогню вздовж його осі далі, ніж упоперек.
export function findTouchedSides({ at, reach }: Pick<Lamp, "at" | "reach">, spot: Vector3, { radius, figure: { height } }: Body): number {
  const half = [radius + LIMB_REACH, height / 2 + LIMB_REACH, radius + LIMB_REACH];
  const away = [spot.x - at.x, spot.y + height / 2 - at.y, spot.z - at.z];
  const nearest = away.map((far, axis) => Math.max(0, Math.abs(far) - half[axis]));
  if (Math.hypot(...nearest) > reach) return 0;
  return [0, 1, 2, 3, 4, 5].reduce((sides, side) => {
    const axis = side >> 1;
    const ahead = away[axis] * (side % 2 ? -1 : 1) + half[axis];
    return ahead > 0 && nearest.every((far, other) => other === axis || ahead >= far) ? sides | (1 << side) : sides;
  }, 0);
}

function findPower({ power, seed, flicker }: Lamp, time: number): number {
  const waver = Math.sin(time * 11 + seed) * 0.4 + Math.sin(time * 17.3 + seed * 2.1) * 0.3 + Math.sin(time * 5.1 + seed * 0.7) * 0.3;
  return power * (1 + waver * flicker);
}

/// Чаша, стовп і держак просто під вогнем не заступають його: інакше під кожним світильником лежить чорна пляма. Стільниця ширша за свічник, тож із нею ціле коло; підлога заступає далі — під нею інша кімната.
export function spareFixtures(material: MeshDistanceMaterial) {
  const patch = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    patch.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("float dist = length", "vec3 away = vWorldPosition - referencePosition; vec3 facing = normalize(cross(dFdx(away), dFdy(away))); bool isFlat = abs(facing.y) > .998; float aside = length(away.xz); if (away.y < .12 && (aside < .42 && away.y > (isFlat ? -.55 : -1.7) || isFlat && aside < .8 && away.y > -.55)) discard;\n\tfloat dist = length");
  };
}
