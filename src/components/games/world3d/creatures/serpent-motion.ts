import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { turnShortly, type FindGround, type Stand } from "../motion/foot-planter";
import type { ActName } from "../motion/hero-motion";
import type { BodyMotion, CreatureBearing } from "./body-motion";
import { ActPlayer, findAct } from "./creature-acts";
import type { CreatureRig } from "./creature-rig";

const UP = new Vector3(0, 1, 0);
const FRONT = new Vector3(0, 0, 1);
/// Метри моделі: довжина й розмах хвилі тіла та у скільки разів вона коротша за саме тіло.
const WAVE = { long: 1.6, wide: 0.2, shorter: 1.15 };
/// Кільце спокою в метрах моделі: радіус біля шиї й на скільки він більшає за оберт, щоб хвіст ліг поруч, а не крізь тіло.
const RING = { tight: 0.29, grow: 0.13 };
/// Найменший радіус згину в півтовщинах тіла: 3 — це півтора діаметра.
const ROUND = 3.1;
const TRAIL_STEP = 0.05;
/// Найкрутіший нахил піднятої шиї, градуси.
const REAR_STEEP = 100;
/// Скільки хребців за грудьми здіймається разом із шиєю.
const RAISED = 5;
const STRIKE_FAR = 0.95;
const ease = (rate: number, seconds: number) => 1 - Math.exp(-rate * seconds);
const wave = (turns: number) => Math.sin(turns * Math.PI * 2);

/// Змія повзе власним слідом: хвиля тіла прив'язана до землі, а не до істоти, тож боки не ковзають, а перетікають.
export class SerpentMotion implements BodyMotion {
  readonly acts = new ActPlayer();
  readonly stand: Stand = { spot: new Vector3(), yaw: 0 };
  /// Від голови до хвоста.
  private readonly nodes: number[];
  private readonly spans: number[];
  private readonly far: number[];
  private readonly spots: Vector3[];
  private readonly heights: number[];
  private readonly long: number;
  private readonly chest: number;
  private readonly jaw: number;
  private readonly tongue: number;
  private readonly fang: number;
  private trail: Vector3[] = [];
  private isPlaced = false;
  private travelled = 0;
  private speed = 0;
  private alert = 0;
  private rear = 0.3;
  /// Скільки тіла зібрано в кільце: 0 — повзе хвилею, 1 — лежить згорнуте.
  private coiled = 1;
  private readonly coilSide: number;
  private readonly gaze = { yaw: 0, pitch: 0 };
  private clock: number;

  constructor(private readonly rig: CreatureRig, private readonly scale: number, private readonly findGround: FindGround, private readonly seed: number) {
    const { facts, rest } = rig;
    this.nodes = [...[...facts.neck].reverse(), ...facts.spine, ...facts.tail].map(rig.find);
    this.spans = this.nodes.map((node, at) => (at ? rest[node].distanceTo(rest[this.nodes[at - 1]]) : 0));
    this.far = this.spans.map((_, at) => this.spans.slice(0, at + 1).reduce((sum, span) => sum + span, 0));
    this.spots = this.nodes.map(() => new Vector3());
    this.heights = this.nodes.map(() => 0);
    // Хвиля вкорочує тіло; середина цього відрізка стоїть у точці істоти.
    this.long = this.far[this.far.length - 1] / WAVE.shorter;
    this.coilSide = wave(seed * 7.1) < 0 ? -1 : 1;
    this.chest = facts.neck.length;
    [this.jaw, this.tongue, this.fang] = ["jaw", "tongue", "fang"].map(rig.find);
    this.clock = seed * 5.3;
  }

  play(name: ActName, isInstant = false) {
    return this.acts.play(findAct("serpent", name), isInstant);
  }

  forget() {
    this.trail = [];
  }

  update(bearing: CreatureBearing, seconds: number) {
    this.clock += seconds;
    this.acts.step(seconds);
    this.alert += (Number(bearing.isAlert) - this.alert) * ease(4, seconds);
    this.followTrail(bearing, seconds);
    this.stand.spot.copy(bearing.spot);
    this.layBody(bearing);
    this.coilBody(bearing, seconds);
    this.drapeBody(bearing, seconds);
    this.raiseFront(bearing, seconds);
    this.strike(bearing);
    this.easeBends();
    this.writeBody();
    this.turnHead(bearing, seconds);
    this.breathe();
  }

  private followTrail({ spot, yaw }: Stand, seconds: number) {
    const last = this.trail[0];
    if (!last || last.distanceTo(spot) > this.long * this.scale) {
      const back = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(this.long * this.scale);
      this.trail = [spot.clone(), spot.clone().add(back)];
      this.coiled = 1;
      this.isPlaced = false;
      return;
    }
    const moved = Math.hypot(spot.x - last.x, spot.z - last.z);
    this.speed += ((seconds > 0 ? moved / seconds : 0) - this.speed) * ease(9, seconds);
    this.travelled += moved / this.scale;
    // Перша точка завжди там, де істота зараз; друга застигає, щойно від неї відійшли на крок.
    if (this.trail.length > 1 && spot.distanceTo(this.trail[1]) < TRAIL_STEP * this.scale) last.copy(spot);
    else this.trail.unshift(spot.clone());
    if (this.trail.length > 160) this.trail.pop();
  }

  /// Точка сліду за along метрів моделі від середини: попереду — за поглядом, позаду — там, де істота вже була.
  private findTrack(along: number, yaw: number): { spot: Vector3; way: Vector3 } {
    const way = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const [first] = this.trail;
    if (along >= 0) return { spot: first.clone().addScaledVector(way, along * this.scale), way };
    let left = -along * this.scale;
    for (let at = 1; at < this.trail.length; at += 1) {
      const [from, to] = [this.trail[at - 1], this.trail[at]];
      const span = Math.hypot(from.x - to.x, from.z - to.z);
      if (span < 1e-5) continue;
      way.copy(from).sub(to).setY(0).divideScalar(span);
      if (left <= span || at === this.trail.length - 1) return { spot: from.clone().addScaledVector(way, -left), way };
      left -= span;
    }
    return { spot: first.clone().addScaledVector(way, -left), way };
  }

  /// Точка хвилі тіла за along метрів моделі від середини; до голови й до кінчика хвоста вигини слабшають. Висоту дає drapeBody: сходинки сліду зібрали б кістки гармошкою.
  private findWave(along: number, yaw: number): Vector3 {
    const { spot, way } = this.findTrack(along, yaw);
    const calm = 1 - 0.75 * MathUtils.smoothstep(along - this.findChest(), 0, 0.5);
    const taper = 1 - 0.45 * MathUtils.smoothstep(0.5 - along / this.long, 0.7, 1);
    const aside = WAVE.wide * calm * taper * wave((this.travelled + along) / WAVE.long + this.seed);
    return spot.add(new Vector3(way.z, 0, -way.x).multiplyScalar(aside * this.scale)).setY(0);
  }

  private findChest = () => this.long * (0.5 - this.far[this.chest] / this.far[this.far.length - 1]);

  /// Від грудей у обидва боки вузли крокують хвилею рівно на довжину кістки: тіло лежить на ній і ніде не збігається гармошкою.
  private layBody({ yaw }: Stand) {
    this.spots[this.chest].copy(this.findWave(this.findChest(), yaw));
    for (const side of [1, -1]) {
      let along = this.findChest();
      for (let at = this.chest - side; at >= 0 && at < this.spots.length; at -= side) {
        const anchor = at + side;
        const span = this.spans[Math.max(at, anchor)];
        let step = span;
        for (let round = 0; round < 3; round += 1) step *= (span * this.scale) / Math.max(1e-4, this.findWave(along + side * step, yaw).distanceTo(this.spots[anchor]));
        along += side * step;
        this.spots[at].copy(this.findWave(along, yaw));
        this.pull(at, anchor);
      }
    }
  }

  /// Сусідні вузли лишаються на відстані кістки.
  private pull(at: number, anchor: number) {
    const way = this.spots[at].clone().sub(this.spots[anchor]);
    const span = this.spans[Math.max(at, anchor)] * this.scale;
    this.spots[at].copy(this.spots[anchor]).addScaledVector(way, span / (way.length() || 1));
  }

  /// У спокої тіло збирається в кільце. Змішуються напрямки кісток, а не місця: довжина ціла, і проміжний вигин не крутіший за крайні.
  private coilBody({ spot, yaw }: Stand, seconds: number) {
    const { scale, spots, chest, spans, coilSide } = this;
    const isMoving = this.speed > 0.1 * scale;
    this.coiled += (Number(!isMoving) * (1 - 0.35 * this.acts.read("limp")) - this.coiled) * ease(isMoving ? 2 : 1.8, seconds);
    if (this.coiled < 1e-3) return;
    const readWay = (at: number) => Math.atan2(spots[at].x - spots[at - 1].x, spots[at].z - spots[at - 1].z);
    const lying = spots.map((_, at) => (at > chest ? readWay(at) : 0));
    const home = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(RING.tight * 0.75 * coilSide * scale).add(spot);
    const shift = home.sub(spots[chest]).setY(0).multiplyScalar(this.coiled);
    for (let at = 0; at <= chest; at += 1) spots[at].add(shift);
    let [turned, apart, before] = [0, 0, yaw + Math.PI];
    for (let at = chest + 1; at < spots.length; at += 1) {
      const step = spans[at] / (RING.tight + (RING.grow * turned) / (Math.PI * 2));
      const ring = yaw + Math.PI + coilSide * (turned + step / 2);
      const wasRing = at === chest + 1 ? before : yaw + Math.PI + coilSide * (turned - step / 2);
      apart += turnShortly(lying[at] - before - (ring - wasRing));
      before = lying[at];
      turned += step;
      const way = ring + apart * (1 - this.coiled);
      spots[at].copy(spots[at - 1]).add(new Vector3(Math.sin(way), 0, Math.cos(way)).multiplyScalar(spans[at] * scale));
    }
  }

  /// Сусідні кістки розходяться не більше, ніж дозволяє товщина тіла: інакше шкіра складається гармошкою.
  private easeBends() {
    const { spots, nodes, rig, spans, scale } = this;
    const anchor = this.chest + RAISED + 3;
    for (const side of [-1, 1]) {
      let before = spots[anchor].clone().sub(spots[anchor - side]).normalize();
      for (let at = anchor + side; at >= 0 && at < spots.length; at += side) {
        const span = spans[Math.max(at, at - side)];
        const way = spots[at].clone().sub(spots[at - side]).normalize();
        const most = span / (ROUND * rig.rest[nodes[at]].y);
        const angle = before.angleTo(way);
        const bend = new Quaternion().setFromUnitVectors(before, way);
        if (angle > most) way.copy(before).applyQuaternion(new Quaternion().slerp(bend, most / angle));
        // Зсув передається далі, тож решта тіла зберігає форму.
        const moved = spots[at - side].clone().addScaledVector(way, span * scale).sub(spots[at]);
        for (let next = at; next >= 0 && next < spots.length; next += side) spots[next].add(moved);
        const lift = Math.max(0, this.heights[at] + rig.rest[nodes[at]].y * scale - spots[at].y);
        for (let next = at; next >= 0 && next < spots.length; next += side) spots[next].y += lift;
        before = spots[at].clone().sub(spots[at - side]).normalize();
      }
    }
  }

  /// Тіло лягає на сходинки, а не пробиває їх: над западинами воно провисає дугою, а на край сходинки натікає, а не стрибає.
  private drapeBody({ spot }: Stand, seconds: number) {
    const under = this.spots.map(({ x, z }) => this.findGround(x, spot.y, z));
    const last = under.length - 1;
    const bed = under.map((height, at) => Math.max(under[Math.max(0, at - 1)], height, under[Math.min(last, at + 1)]));
    const goal = [...bed];
    for (let round = 0; round < 24; round += 1) bed.forEach((height, at) => {
      goal[at] = Math.max(height, (goal[Math.max(0, at - 1)] + goal[Math.min(last, at + 1)]) / 2 - 0.008 * this.scale);
    });
    goal.forEach((height, at) => { this.heights[at] = this.isPlaced ? this.heights[at] + (height - this.heights[at]) * ease(16, seconds) : height; });
    this.isPlaced = true;
    this.nodes.forEach((node, at) => { this.spots[at].y = this.heights[at] + this.rig.rest[node].y * this.scale; });
  }

  private raiseFront({ yaw }: Stand, seconds: number) {
    const { scale, chest, spots, far } = this;
    const limp = this.acts.read("limp");
    const isMoving = this.speed > 0.1 * scale;
    this.rear += (Math.max(isMoving ? 0.2 : 0.55, this.alert) - this.rear) * ease(3.5, seconds);
    const rear = Math.max(0, this.rear + this.acts.read("rise")) * (1 - limp);
    const lifted = Math.min(1, rear * 3);
    const sway = wave(this.clock * 0.16) * 14 * rear;
    // Замах і біль відхиляють шию далі назад: піднімається лише вершина дуги, тож вона не зминається.
    const peak = Math.min(118, rear * REAR_STEEP - Math.min(0, this.acts.read("ahead")) * 70 * (1 - limp));
    // Голову повертає шия: вона вигинається вбік, а не скручується в потилиці.
    const aside = (this.gaze.yaw + this.acts.read("headYaw")) * 0.7 * lifted;
    const foot = chest + RAISED;
    const ways = spots.slice(0, foot).map((spot, at) => spot.clone().sub(spots[at + 1]).normalize());
    for (let at = foot - 1; at >= 0; at -= 1) {
      const share = (far[foot] - far[at]) / far[foot];
      const arc = MathUtils.smoothstep(share, 0, 0.5) * (1 - MathUtils.smoothstep(share, 0.5, 1.04));
      const lying = Math.atan2(ways[at].x, ways[at].z);
      const toFront = MathUtils.euclideanModulo(yaw - lying + Math.PI, Math.PI * 2) - Math.PI;
      const heading = lying + toFront * share * lifted + MathUtils.degToRad(sway * share + aside * share * share);
      const steep = Math.asin(MathUtils.clamp(ways[at].y, -1, 1)) * (1 - share * lifted) + MathUtils.degToRad(peak * arc);
      const span = this.spans[at + 1] * scale;
      spots[at].copy(spots[at + 1]).add(new Vector3(Math.sin(heading) * Math.cos(steep), Math.sin(steep), Math.cos(heading) * Math.cos(steep)).multiplyScalar(span));
      spots[at].y = Math.max(spots[at].y, this.heights[at] + this.rig.rest[this.nodes[at]].y * scale);
    }
  }

  /// Кидок випростує передню третину: голова летить до цілі, а решта тіла тримає її за якір. Замах назад робить raiseFront.
  private strike({ yaw, spot }: Stand) {
    const ahead = this.acts.read("ahead") * STRIKE_FAR * this.scale;
    const limp = this.acts.read("limp");
    if (ahead < 1e-3 || limp > 0.5) return;
    const anchor = this.chest + 8;
    const hold = this.spots[anchor].clone();
    const goal = this.spots[0].clone().add(new Vector3(Math.sin(yaw), -0.28, Math.cos(yaw)).multiplyScalar(ahead));
    // Повністю тіло не випростується: у кидку лишається вигин, що несе голову.
    const way = goal.clone().sub(hold);
    goal.copy(hold).add(way.clampLength(0, (this.far[anchor] - this.far[0]) * this.scale * 0.88));
    for (let round = 0; round < 5; round += 1) {
      this.spots[0].copy(goal);
      for (let at = 1; at <= anchor; at += 1) this.pull(at, at - 1);
      this.spots[anchor].copy(hold);
      for (let at = anchor - 1; at >= 0; at -= 1) this.pull(at, at + 1);
      for (let at = 1; at < anchor; at += 1) this.spots[at].y = Math.max(this.spots[at].y, spot.y + this.rig.rest[this.nodes[at]].y * this.scale * 0.95);
    }
  }

  private writeBody() {
    const { rig, spots, nodes, scale } = this;
    const lying = this.chest + RAISED + 1;
    const { spot } = this.stand;
    const twist = this.acts.read("roll");
    const ways = spots.map((_, at) => spots[Math.max(0, at - 1)].clone().sub(spots[Math.min(spots.length - 1, at + 1)]).normalize());
    nodes.forEach((node, at) => { rig.spots[node].copy(spots[at]).sub(spot).divideScalar(scale); });
    const layFlat = (at: number) => new Quaternion().setFromAxisAngle(UP, Math.atan2(ways[at].x, ways[at].z)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.asin(MathUtils.clamp(ways[at].y, -1, 1))));
    for (let at = lying; at < nodes.length; at += 1) rig.turns[nodes[at]].copy(layFlat(at));
    // Піднята шия може стати сторч чи відхилитися назад, тож бік вона бере від тіла, що лежить: живіт завжди знизу.
    const side = new Vector3(1, 0, 0).applyQuaternion(rig.turns[nodes[lying]]);
    for (let at = lying - 1; at >= 0; at -= 1) {
      side.addScaledVector(ways[at], -side.dot(ways[at])).normalize();
      rig.turns[nodes[at]].setFromRotationMatrix(new Matrix4().makeBasis(side, ways[at].clone().cross(side), ways[at]));
    }
    if (twist) nodes.forEach((node, at) => rig.turns[node].multiply(new Quaternion().setFromAxisAngle(FRONT, MathUtils.degToRad(twist * (0.7 + 0.5 * Math.sin(at * 0.45 + this.seed * 9))))));
  }

  private turnHead({ lookAt, yaw }: CreatureBearing, seconds: number) {
    const { rig, gaze, acts, nodes } = this;
    const limp = acts.read("limp");
    const head = nodes[0];
    let [toYaw, toPitch] = [wave(this.clock * 0.09 + this.seed) * 22 * (1 - this.alert), 6];
    if (lookAt && limp < 0.1) {
      const way = lookAt.clone().sub(this.spots[0]);
      toYaw = MathUtils.clamp(MathUtils.radToDeg(MathUtils.euclideanModulo(Math.atan2(way.x, way.z) - yaw + Math.PI, Math.PI * 2) - Math.PI), -75, 75);
      toPitch = MathUtils.clamp(-MathUtils.radToDeg(Math.atan2(way.y, Math.hypot(way.x, way.z))), -30, 30);
    }
    gaze.yaw += (toYaw - gaze.yaw) * ease(5, seconds);
    gaze.pitch += (toPitch - gaze.pitch) * ease(5, seconds);
    const wanted = new Quaternion().setFromAxisAngle(UP, yaw + MathUtils.degToRad(gaze.yaw + acts.read("headYaw"))).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(gaze.pitch + acts.read("head"))));
    [0.9, 0.5, 0.2].forEach((share, at) => rig.turns[nodes[at]].slerp(wanted, share * (1 - limp)));
    // Потилиця сидить на шиї, тож повернена голова не відривається від неї.
    const jawOpen = Math.max(acts.read("jaw"), 0);
    this.hang(this.jaw, head, new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(-rig.facts.jawOpen * (1 - jawOpen * 1.5))));
    this.hang(this.tongue, head, new Quaternion());
    // Ікла лежать уздовж піднебіння й випростуються разом із щелепою.
    this.hang(this.fang, head, new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(82 * (1 - MathUtils.smoothstep(jawOpen, 0.05, 0.5)))));
    const flick = (this.clock * 0.42 + this.seed) % 1;
    const out = flick < 0.24 && !limp ? Math.sin((flick / 0.24) * Math.PI) : 0;
    rig.spots[this.tongue].add(new Vector3(0, out * wave(this.clock * 7) * 0.012, -0.075 + out * 0.135).applyQuaternion(rig.turns[head]));
  }

  private hang(bone: number, parent: number, turn: Quaternion) {
    const { rig } = this;
    rig.spots[bone].copy(rig.rest[bone]).sub(rig.rest[parent]).applyQuaternion(rig.turns[parent]).add(rig.spots[parent]);
    rig.turns[bone].copy(rig.turns[parent]).multiply(turn);
  }

  /// Хвиля подиху біжить боками від грудей.
  private breathe() {
    const isAlive = this.acts.read("limp") < 0.5;
    this.nodes.forEach((node, at) => {
      const near = Math.max(0, 1 - Math.abs(at - this.chest - 3) / 6);
      this.rig.swells[node] = 1 + (isAlive ? near * (0.5 + 0.5 * wave(this.clock * 0.35 - at * 0.03)) * 0.045 : 0);
    });
  }
}
