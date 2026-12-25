import { Group, Vector3 } from "three";
import { offerReopeningOnce } from "@/lib/offline/offer-reopening";
import { buildLevelFile } from "@/rules/world3d/assets/asset-address";
import type { HeroGear } from "@/rules/world3d/heroes/items";
import type { LightNode, WorldDocument, WorldRuntime } from "@/rules/world3d/nodes";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { Body } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { frameBodies } from "../../actors/frame-duel";
import { isPointCovered } from "../../actors/label-sight";
import { centreInFreeArea } from "../../actors/label-walls";
import { FIRST_LEVEL, ModelFigure, type ActorModel } from "../../actors/model-figure";
import { ModelMissing, ModelStore } from "../../assets/model-loader";
import type { WorldContext, WorldExtension } from "../../session/world-extension";
import { tellTrialStatus, useModelTrial, type ModelTrial, type TrialLight } from "../../../hero-workshop/model-trial";
import { buildOwnAssetUrl } from "./own-asset-url";

const SWORD: HeroGear = { main: "sword", off: null };
const RINGS_MM = [0, 1500, 2500, 4000, 6000];
const TURNS = 8;
/// Спершу дивимось так, як дивиться людина, далі дедалі більше обходимо збоку.
const LOOK_TURNS = [0, 1, -1, 2, -2, 3, -3, 4].map((step) => (step * Math.PI) / 4);
/// Щоб повітря лишалось і між тілами, що стоять поруч.
const GAP_MM = 400;
const BODY_LIMITS = { least: 400, most: 2000 };
/// Над сусідом висить його імʼя, а примірювана фігура в ударі ступає вперед і вбік.
const NEIGHBOUR_AIR = 0.6;
/// Фігура стоїть обличчям до камери й в ударі ступає до неї: без запасу стопи ховались би за смугою примірки.
const STRIKE_STEP_MM = 1200;
/// Стопи, груди й голова: фігуру видно на весь зріст.
const SEEN_SHARES = [0.08, 0.5, 0.95];
/// Рівень погляду камери над підлогою.
const EYE_LIFT_MM = 900;
const LOOK_DISTANCE = 7;
/// Після дотику удар ще має дограти.
const STRIKE_TAIL_SECONDS = 1.5;

type Standing = { place: Vec3Mm; yaw: number };
/// Зміна графіки відкриває світ заново, а модель має лишитись там, де її роздивляються.
const standings = new WeakMap<ActorModel, Standing>();

export const openModelTrial = (context: WorldContext): WorldExtension => new TrialStand(context);

/// Пробна фігура стоїть лише на полотні автора: її немає серед учасників, тож прицілу, туману й чернеток вона не стосується.
class TrialStand implements WorldExtension {
  private world: { document: WorldDocument; runtime: WorldRuntime; runtimeKey: string } | null = null;
  private lit: TrialLight = "now";
  private place: Vec3Mm | null = null;
  private assetKey = "";
  private store: ModelStore | null = null;
  private figure: ModelFigure | null = null;
  private readonly root = new Group();
  /// Фігура сама стає на місце у світі, тож група лишається в нулі: інакше зсув додався б двічі.
  private readonly spot = new Vector3();
  private yaw = 0;
  private strikes = 0;
  private strikeSeconds = 0;
  private readonly off: () => void;

  constructor(private readonly context: WorldContext) {
    this.off = useModelTrial.subscribe(({ trial }, before) => trial !== before.trial && this.follow(trial));
  }

  showWorld(snapshot: WorldSnapshot, document: WorldDocument) {
    const runtimeKey = JSON.stringify(snapshot.runtime);
    if (this.world?.document !== document || this.world.runtimeKey !== runtimeKey) {
      this.world = { document, runtime: snapshot.runtime, runtimeKey };
      this.lit = "now";
    }
    this.follow(useModelTrial.getState().trial);
  }

  update(seconds: number): boolean {
    if (!this.figure || !this.place) return false;
    const { stage } = this.context;
    const { now, camera } = stage.rig;
    this.root.visible = this.figure.root.visible = !stage.cutaway.isPointHidden([this.place[0], this.place[1] + 100, this.place[2]]);
    this.figure.update({ spot: this.spot, yaw: this.yaw, speed: 0, way: "walk", lookAt: null, camera: camera.position, cameraPitch: now.pitch }, new Vector3(stage.shared.uWind.value.x, 0, stage.shared.uWind.value.y), seconds);
    if (this.strikeSeconds <= 0) return false;
    this.strikeSeconds -= seconds;
    stage.lamps.refreshShadows(this.spot);
    return true;
  }

  dispose() {
    this.off();
    this.clear();
  }

  private follow(trial: ModelTrial | null) {
    if (!this.world) return;
    const assetKey = trial ? `${trial.asset.assetId}:${trial.asset.version}` : "";
    if (assetKey !== this.assetKey) {
      this.clear();
      this.assetKey = assetKey;
      if (trial) this.bring(trial).catch((error: unknown) => this.assetKey === assetKey && tellTrialStatus(error instanceof ModelMissing ? "missing" : "failed"));
    }
    this.light(trial?.light ?? "now");
    this.figure?.setAlert(trial?.isArmed ?? false);
    if (trial && trial.strikes > this.strikes) this.strikeSeconds = (this.figure?.play("slash") ?? 0) + STRIKE_TAIL_SECONDS;
    this.strikes = trial?.strikes ?? 0;
    this.context.wake();
  }

  private async bring({ asset, hasHands, isLiving }: ModelTrial) {
    const { stage, crew, navigator, isCalm, wake } = this.context;
    const store = new ModelStore(stage.shared, (own, level) => buildOwnAssetUrl(own, buildLevelFile(level)), { isMissingFinal: true, onCodeLost: offerReopeningOnce });
    this.store = store;
    tellTrialStatus("loading");
    const model = await store.load(asset, FIRST_LEVEL);
    if (this.store !== store) return;
    const body = measureBody(model.size);
    const { place, yaw } = standings.get(asset) ?? findStanding(stage, crew.list().map(({ spot, radius, figure }) => ({ spot, radius, height: figure.height })), body);
    standings.set(asset, { place, yaw });
    [this.place, this.yaw] = [place, yaw];
    this.spot.set(place[0], place[1], place[2]).divideScalar(1000);
    this.light(useModelTrial.getState().trial?.light ?? "now");
    navigator.setMode("free", null);
    /// Обхід збоку — одразу: зсув кадру рахується з того боку, з якого камера дивиться вже зараз.
    navigator.lookAt(place, { distance: LOOK_DISTANCE, yaw, isInstant: yaw !== stage.rig.now.yaw });
    centreInFreeArea(this.context);
    frameBodies(this.context, listEdges(this.spot, body, yaw, isLiving ? STRIKE_STEP_MM : 0));
    /// Шейдери збираємо на схованій фігурі, інакше перший її кадр завмре.
    const figure = new ModelFigure(model, {
      asset, store, isCalm, wake, seed: asset.assetId, isLight: stage.quality === "light", settle: stage.settle, gear: hasHands ? SWORD : null,
      findGround: (x, y, z) => (stage.space.findSurfaceNear([x * 1000, y * 1000, z * 1000])?.y ?? y * 1000) / 1000,
    });
    this.root.add(figure.root);
    this.root.visible = false;
    stage.scene.add(this.root);
    await stage.settle().catch(() => undefined);
    if (this.store !== store) return figure.dispose();
    this.figure = figure;
    figure.setAlert(useModelTrial.getState().trial?.isArmed ?? false);
    stage.lamps.refreshShadows(this.spot);
    tellTrialStatus("ready");
    wake();
  }

  /// Сервер про світло не знає: міняється лише те, що намальовано тут.
  private light(light: TrialLight) {
    if (light === this.lit || !this.world || (light !== "now" && !this.place)) return;
    this.lit = light;
    const { document, runtime } = this.world;
    this.context.stage.show(light === "now" ? document : relight(document, light, this.place!, this.yaw), runtime);
  }

  private clear() {
    this.figure?.dispose();
    this.store?.dispose();
    this.root.removeFromParent();
    [this.figure, this.store, this.place, this.assetKey, this.strikes, this.strikeSeconds] = [null, null, null, "", 0, 0];
  }
}

/// Розкинуті руки ходити не заважають, тож ширину дає глибина моделі.
function measureBody({ y, z }: Vector3): Body {
  return { radius: Math.min(BODY_LIMITS.most, Math.max(BODY_LIMITS.least, z * 500)), height: y * 1000 };
}

function listEdges({ x, y, z }: Vector3, { radius, height }: Body, yaw: number, stepMm: number) {
  const ahead = radius + stepMm;
  return [[radius, 0], [-radius, 0], [0, radius], [0, -radius], [Math.sin(yaw) * ahead, Math.cos(yaw) * ahead]]
    .map(([right, back]) => ({ spot: new Vector3(x + right / 1000, y, z + back / 1000), height: height / 1000 }));
}

type Neighbour = { spot: Vector3; radius: number; height: number };
type TrialStage = Pick<WorldContext["stage"], "cutaway" | "rock" | "world"> & { space: Pick<WorldContext["stage"]["space"], "findSurfaceNear" | "isBodyClear" | "findRayHit">; rig: Pick<WorldContext["stage"]["rig"], "now" | "want" | "findPosition"> };

/// Вільне місце, де між камерою й фігурою нікого й нічого. Спершу найближче до погляду, потім те саме з іншого боку, далі впритул до сусідів; у цілковитій тісноті — просто там, куди дивляться.
export function findStanding(stage: TrialStage, neighbours: readonly Neighbour[], body: Body): Standing {
  const { space, rig: { now: { target, yaw } } } = stage;
  const eyeLevel: Vec3Mm = [target.x * 1000, target.y * 1000 - EYE_LIFT_MM, target.z * 1000];
  const places = listFreePlaces(space, eyeLevel, neighbours, body);
  const roomy = neighbours.map(({ spot, radius, height }) => ({ spot, radius: radius + NEIGHBOUR_AIR, height: height + NEIGHBOUR_AIR }));
  for (const covers of [roomy, neighbours]) for (const turn of LOOK_TURNS) {
    const seen = places.find((place) => isWholeSeen(stage, place, yaw + turn, covers, body));
    if (seen) return { place: seen, yaw: yaw + turn };
  }
  const [x, y, z] = eyeLevel;
  return { place: places[0] ?? [Math.round(x), space.findSurfaceNear(eyeLevel, 2 * EYE_LIFT_MM)?.y ?? Math.round(y), Math.round(z)], yaw };
}

function listFreePlaces(space: TrialStage["space"], [x, y, z]: Vec3Mm, neighbours: readonly Neighbour[], body: Body): Vec3Mm[] {
  return RINGS_MM.flatMap((ring) => Array.from({ length: ring ? TURNS : 1 }, (_, turn): Vec3Mm[] => {
    const angle = (turn / TURNS) * Math.PI * 2;
    const at: Vec3Mm = [Math.round(x + Math.sin(angle) * ring), y, Math.round(z + Math.cos(angle) * ring)];
    const ground = space.findSurfaceNear(at, 2 * EYE_LIFT_MM);
    if (!ground) return [];
    const place: Vec3Mm = [at[0], ground.y, at[2]];
    const isApart = neighbours.every(({ spot, radius }) => Math.hypot(spot.x * 1000 - place[0], spot.z * 1000 - place[2]) >= radius * 1000 + body.radius + GAP_MM);
    return isApart && space.isBodyClear(place, body) ? [place] : [];
  }).flat());
}

function isWholeSeen(stage: TrialStage, [x, y, z]: Vec3Mm, yaw: number, neighbours: readonly Neighbour[], body: Body): boolean {
  const { rig } = stage;
  const target = new Vector3(x, y + EYE_LIFT_MM, z).divideScalar(1000);
  const eye = rig.findPosition({ target, yaw, pitch: rig.want.pitch, distance: LOOK_DISTANCE }, rig.want.pitch);
  return SEEN_SHARES.every((share) => {
    const point = new Vector3(x, y + body.height * share, z).divideScalar(1000);
    return !isPointCovered(stage, eye, point, body.radius / 1000) && !neighbours.some((neighbour) => isBetween(neighbour, eye, point));
  });
}

function isBetween({ spot, radius, height }: Neighbour, eye: Vector3, point: Vector3): boolean {
  const way = point.clone().sub(eye);
  const share = ((spot.x - eye.x) * way.x + (spot.z - eye.z) * way.z) / (way.x ** 2 + way.z ** 2);
  if (share <= 0 || share >= 1) return false;
  const nearest = eye.clone().addScaledVector(way, share);
  return Math.hypot(nearest.x - spot.x, nearest.z - spot.z) < radius && nearest.y < spot.y + height && nearest.y > spot.y;
}

export function relight({ settings, nodes }: WorldDocument, light: Exclude<TrialLight, "now">, [x, y, z]: Vec3Mm, yaw: number): WorldDocument {
  if (light === "sun") return { nodes, settings: { ...settings, hour: 12, weather: "clear", isUnderground: false } };
  const aside = yaw + 0.8;
  const lamp: LightNode = { id: "model-trial-lamp", kind: "light", at: [Math.round(x + Math.sin(aside) * 2000), y + 1900, Math.round(z + Math.cos(aside) * 2000)], yaw: 0, style: "bare", color: 0xffb765, power: 24, reach: 10_000 };
  return { nodes: [...nodes, lamp], settings: { ...settings, hour: 0, weather: "clear" } };
}
