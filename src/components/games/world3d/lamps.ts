import { Group, PointLight, ShaderChunk, Vector3, type MeshDistanceMaterial } from "three";
import { isLightOn, type LightNode, type LightStyle, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { findOwnLights } from "@/rules/world3d/prop-lights";
import { findOwnShare, isCutAway, pickSpread, pickWallLayers, probeLamp, rateProbe, type FindClear, type FindHolder, type LampView, type Probe } from "./lamp-choice";
import { hashText, hexTint } from "./mesh-writer";
import { buildShadowMap } from "./shadow-map";

type Lamp = { id: string; at: Vector3; color: readonly [number, number, number]; power: number; reach: number; flame: number; layer: number; softness: number; flicker: number; seed: number };
type Beam = Probe & { lampId: string; seen: number };
type Slot = { light: PointLight; lamp: Lamp | null; share: number; isStale: boolean };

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
const KEEP = 2;
/// Погляд до плям ліхтарів — сотні променів крізь світ: за кадр оцінюємо кілька плям, а коло проходимо щонайбільше за пів секунди.
const RATE_FRAMES = 30;
/// Камера, що за кадр опинилася далі, — в іншому місці: старого світла там не видно, тож плавно змінювати його нема для кого.
const CUT_METERS = 5;

/// Свічки по всьому колу люстри розмивають тінь: з однієї точки під столом лежала б різка чорна рамка.
const SHADOW_SOFTNESS = 2.2;
const WIDE_SOFTNESS: Partial<Record<string, number>> = { chandelier: 16 };

/// Камін, жаровня й багаття — одного виду: відрізняє їх лише предмет, у якому горить вогонь.
const mapLampProps = (nodes: readonly WorldNode[], lights: readonly LightNode[]) => new Map(nodes.flatMap((node) => (node.kind === "prop" ? findOwnLights(node, lights).map(({ id }) => [id, node.model] as const) : [])));
const findFlameMeters = (style: LightStyle, prop?: string) => (prop === "campfire" ? CAMPFIRE_METERS : (FLAME_METERS[style] ?? FIRE_METERS));

/// Стале число точкових світел: ті, чиє світло найпомітніше в кадрі, світять по-справжньому, решта — відблиском у обʼємі.
export class Lamps {
  readonly root = new Group();
  private readonly slots: Slot[];
  private lamps: Lamp[] = [];
  private turn = 0;
  private beams: Beam[] = [];
  private rated = 0;
  private readonly lastEye = new Vector3(Infinity, 0, 0);
  /// Скільком лампам дозволено світити. Світел у сцені стільки ж: їхнє число вшите в шейдери, а погашена майже нічого не коштує.
  limit: number;

  constructor(count: number, private readonly hasShadows: boolean) {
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
      return { light, lamp: null, share: 0, isStale: false };
    });
  }

  show(nodes: readonly WorldNode[], runtime: WorldRuntime) {
    const lights = nodes.filter((node): node is LightNode => node.kind === "light" && isLightOn(node, runtime));
    const props = mapLampProps(nodes, lights);
    const layers = pickWallLayers(nodes.filter((node) => node.kind === "light"));
    this.lamps = lights.map((node) => ({
      id: node.id, at: new Vector3(node.at[0] / 1000, node.at[1] / 1000, node.at[2] / 1000), color: hexTint(node.color), power: node.power * POWER_SCALE, reach: (node.reach / 1000) * LAMP_SPREAD, flame: findFlameMeters(node.style, props.get(node.id)), layer: this.hasShadows ? 0 : layers.get(node.id)!, softness: WIDE_SOFTNESS[props.get(node.id) ?? ""] ?? SHADOW_SOFTNESS, flicker: FLICKERS[node.style], seed: hashText(node.id) % 100,
    }));
    this.aim((lamp) => {
      const known = this.beams.filter(({ lampId }) => lampId === lamp.id);
      return known.length ? known : [{ at: lamp.at, open: lamp.at, worth: lamp.power, holder: lamp.id }];
    });
    this.refreshShadows();
  }

  /// Коли відомо, де стіни, знаємо й плями, які ліхтар справді кладе.
  survey(findClear: FindClear, findHolder?: FindHolder) {
    this.aim((lamp) => probeLamp(lamp, findClear, findHolder));
  }

  private aim(findProbes: (lamp: Lamp) => Probe[]) {
    this.beams = this.lamps.flatMap((lamp) => findProbes(lamp).map((probe) => ({ ...probe, lampId: lamp.id, seen: 0 })));
    this.rated = 0;
  }

  refreshShadows(near?: Vector3) {
    if (!this.hasShadows) return;
    for (const slot of this.slots) if (slot.lamp && (!near || near.distanceTo(slot.lamp.at) < slot.lamp.reach)) slot.isStale = true;
  }

  update(view: LampView, seconds: number, time: number, findStrength: (at: Vector3) => number) {
    const isCut = this.lastEye.distanceTo(view.camera.position) > CUT_METERS;
    this.lastEye.copy(view.camera.position);
    if (isCut) this.rated = 0;
    const lit = new Set(this.slots.map(({ lamp }) => lamp?.id));
    const held: typeof lit = isCut ? new Set() : lit;
    this.rateSome(view, held);
    const chosen = this.choose(view, findStrength, held);
    const waiting = chosen.filter(({ id }) => !lit.has(id));
    for (const slot of this.slots) {
      const wanted = slot.lamp && chosen.find(({ id }) => id === slot.lamp!.id);
      slot.share = Math.min(1, Math.max(0, slot.share + (wanted ? seconds : -seconds) * 2.2));
      if (wanted && wanted !== slot.lamp) this.place(slot, wanted);
      if (!wanted && (isCut || slot.share <= 0)) {
        this.place(slot, waiting.shift() ?? null);
        /// З тінями розгоряємося з нуля: доки карта тіней стара, світло пройшло б крізь стіни.
        slot.share = isCut && slot.lamp && !this.hasShadows ? 1 : 0;
      }
      const { lamp, light, share } = slot;
      if (!lamp) { light.intensity = 0; continue; }
      const waver = Math.sin(time * 11 + lamp.seed) * 0.4 + Math.sin(time * 17.3 + lamp.seed * 2.1) * 0.3 + Math.sin(time * 5.1 + lamp.seed * 0.7) * 0.3;
      /// Квадрат частки: оку згасання здається рівномірним, без ривка на початку розгоряння.
      light.intensity = lamp.power * findStrength(lamp.at) * share * share * (1 + waver * lamp.flicker);
    }
    this.refreshOneShadow();
  }

  private rateSome(view: LampView, held: ReadonlySet<string | undefined>) {
    const { beams } = this;
    const count = this.rated ? Math.ceil(beams.length / RATE_FRAMES) : beams.length;
    for (let turn = 0; turn < count; turn += 1) {
      const beam = beams[this.rated++ % beams.length];
      beam.seen = rateProbe(beam, view, held.has(beam.lampId));
    }
  }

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
    return pickSpread(this.lamps.filter((lamp) => !isUseless(lamp)), this.limit, findClaim);
  }

  /// Тінь одного ліхтаря — шість проходів усієї сцени, тож за кадр оновлюється лише один, по черзі.
  private refreshOneShadow() {
    const order = this.slots.map((_, index) => (this.turn + index) % this.slots.length);
    const at = order.find((index) => this.slots[index].isStale);
    if (at === undefined) return;
    this.slots[at].isStale = false;
    const { shadow } = this.slots[at].light;
    /// Карта зʼявляється разом із першим малюванням: порожня, але вже привʼязана, вона ламає кожен виклик малювання.
    shadow.map ??= buildShadowMap(shadow.mapSize.x, true);
    shadow.needsUpdate = true;
    this.turn = at + 1;
  }

  dispose() {
    this.slots.forEach(({ light }) => light.dispose());
    this.root.removeFromParent();
  }

  private place(slot: Slot, lamp: Lamp | null) {
    slot.lamp = lamp;
    if (!lamp) return;
    slot.light.position.copy(lamp.at);
    slot.light.color.setRGB(...lamp.color);
    slot.light.distance = lamp.reach;
    slot.light.decay = lamp.flame + lamp.layer * 8;
    slot.light.shadow.radius = lamp.softness;
    slot.light.shadow.camera.far = lamp.reach;
    slot.light.shadow.camera.updateProjectionMatrix();
    slot.isStale = this.hasShadows;
  }
}

/// Чаша, стовп і держак просто під вогнем не заступають його: інакше під кожним світильником лежить чорна пляма. Рівна підлога заступає далі — під нею інша кімната.
export function spareFixtures(material: MeshDistanceMaterial) {
  const patch = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    patch.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("float dist = length", "vec3 away = vWorldPosition - referencePosition; vec3 facing = normalize(cross(dFdx(away), dFdy(away))); if (away.y < .12 && away.y > -1.7 && length(away.xz) < .42 && (away.y > -.55 || abs(facing.y) < .998)) discard;\n\tfloat dist = length");
  };
}
