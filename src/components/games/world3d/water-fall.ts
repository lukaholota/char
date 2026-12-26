import { BufferAttribute, BufferGeometry } from "three";
import type { WaterNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import type { Ground } from "./build-terrain";
import { createDice, hashText, mixTint, type Dice } from "./mesh-writer";
import { findTopLimit, readBank, type Stone } from "./water-stones";

const GRAVITY = 9.8;
const ROWS = 30;
const [FEW_COLUMNS, MANY_COLUMNS] = [4, 8];
const TICK = 0.025;
const LIP = -1.9;
/// Струмінь біжить на такій відстані від рельєфу: скеляста шкіра випирає з нього.
const OFF_WALL = 0.32;
/// Плівка тримається каменя, але не ховається під його скелясту шкіру.
const FILM_ROWS = 12;
const FILM_OFF = 0.24;
export const [BODY, FROTH, FILM, WAKE, ROLL] = [0, 1, 2, 3, 4];
/// Далі від порога підніжжя не буває: пологішою кручею вода котилась би повз плесо.
const FARTHEST_FOOT = 3;

type Step = { x: number; y: number; z: number; wide: number; burst: number };
/// Координати у власних осях водоспаду: x — упоперек, y — від плеса вгору, z — за течією.
export type Jet = { path: Step[]; strikes: Step[]; foot: Step; power: number; seed: number };
type Point = [x: number, y: number, z: number];
export type FallPlan = { node: WaterNode; jets: Jet[]; stones: Stone[]; film: Point[][] };
type Slot = { x: number; wide: number; share: number };
type FindWall = (x: number, z: number) => number;

export const FALL_VERTEX = /* glsl */ `attribute vec4 sheet; attribute vec3 jet; varying vec4 vSheet; varying vec3 vJet; varying vec3 vWorld;
void main(){ vSheet=sheet; vJet=jet; vec4 at=modelMatrix*vec4(position,1.); vWorld=at.xyz; gl_Position=projectionMatrix*viewMatrix*at; }`;

/// Плівка на мокрій скелі, піна довкола каменя (дуга перед ним, хвіст за ним) і бурун під струменем. Клин і хвіст у кожного каменя свої: довжину, бік і товщину дає зерно.
const THIN_FOAM = /* glsl */ `
vec2 findThinFoam(vec2 at,float reach,float kind){ float seed=vJet.z, time=uTime*uPace;
  if(kind<2.5){ float run=.62*sqrt(at.y+.1)-time*.55; float strand=texture2D(uWater,vec2(at.x*.5+seed,run*.2)).z, thread=texture2D(uWater,vec2(at.x*1.6+seed,run*.42)).z; return vec2(smoothstep(.5,.76,strand*.6+thread*.4)*smoothstep(1.,.75,abs(vJet.x))*smoothstep(0.,.3,at.y)*.28,.5); }
  float along=at.y-time*(kind<3.5?.9:1.6); float lace=texture2D(uWater,vec2(at.x*.42+seed,along*(kind<3.5?.36:.17))).z, bubble=texture2D(uWater,vec2(at.x*.55+seed,along*.4)).w;
  if(kind>3.5){ float body=smoothstep(0.,.3,at.y)*smoothstep(reach,reach*.25,at.y+(lace-.5)*.9)*smoothstep(1.,.5,abs(vJet.x)+(lace-.5)*.5); return vec2(smoothstep(.12,.75,body*(.55+lace*.55+bubble*.35))*.9,.7+.35*lace); }
  float rim=reach*.74, ahead=length(at)-rim, thick=(.05+rim*.16)*(.5+fract(seed*5.3)), skew=(seed-.5)*rim*.9; float bow=smoothstep(rim*.15,-rim*.5,at.y)*smoothstep(-.25,0.,ahead)*smoothstep(thick,0.,ahead)*smoothstep(rim*1.1,rim*.2,abs(at.x-skew));
  float span=.5+fract(seed*9.7), past=max(0.,at.y+rim*.2)/(rim+span), arm=abs(abs(at.x-skew*past*.5)-rim*(.95-.35*past))/(.06+rim*(.14+.2*past)), lee=smoothstep(rim*.9,0.,abs(at.x-skew*past*.5)); float tail=step(-rim*.2,at.y)*smoothstep(0.,.25,past)*smoothstep(1.,.1,past)*max(smoothstep(1.,.1,arm),lee*.75*smoothstep(.45,.75,past+.15));
  float lump=waterNoise(vec2(at.x*1.5,along)*2.7+seed*40.)*.45+waterNoise(vec2(at.x*1.3,along)*7.9+seed*17.)*.3+bubble*.35; float amount=max(bow*.8,tail*.72); return vec2(smoothstep(.0,.42,lump-1.+amount)*smoothstep(0.,.15,amount)*.72,.55+.4*lace); }`;

/// Вночі місяць бачить лише біле: піна й пара світліють, а сама вода лишається темною. Під дахом і в печері місяця немає.
export const MOONLIGHT = /* glsl */ `
vec3 findMoonlight(float open){ return vec3(.034,.043,.06)*smoothstep(.12,.045,uFogSun.r)*open*open; }`;

/// Струмінь угорі скляний, на уступах розбивається й біліє, краї рвуться на нитки. jet: бік −1..1, сплеск, зерно.
export const FALL_LOOK = /* glsl */ `
uniform float uDaylight; varying vec4 vSheet; varying vec3 vJet; varying vec3 vWorld;
${MOONLIGHT}${THIN_FOAM}
void main(){ vec4 bounced=readLight(vWorld+vec3(0.,0.,.6)); vec3 ambient=uFogNear*mix(.12,vSheet.w>2.5?1.:mix(.55,1.,uDaylight),bounced.a)+bounced.rgb*.5+uFogSun*.14*bounced.a; ambient=mix(ambient,vec3(dot(ambient,vec3(.33))),.9);
  if(vSheet.w>1.5){ vec2 thin=findThinFoam(vSheet.xy,vSheet.z,vSheet.w); if(thin.x<.004) discard; gl_FragColor=vec4(applyFog(vec3(.94,.98,.97)*thin.y*(ambient+(vSheet.w>2.5?findMoonlight(bounced.a):vec3(0.))),vWorld,cameraPosition,bounced.a),thin.x); return; }
  float x=vSheet.x, down=vSheet.z, sheet=vSheet.w, burst=vJet.y, seed=vJet.z; float run=.62*sqrt(vSheet.y+.1)-uTime*uPace*(1.-.25*burst);
  float wander=(texture2D(uWater,vec2(x*.06+seed+sheet*.4,run*.13)).z-.5)*.7; vec2 thick=vec2((x+wander)*.34+seed+sheet*.43,run*.11), thin=vec2((x+wander*.6)*.75+seed*3.+sheet*.19,run*.24);
  float broad=texture2D(uWater,thick).z, strand=texture2D(uWater,thin).z, thread=texture2D(uWater,vec2(x*1.9+wander,run*.33+seed)).z, lace=texture2D(uWater,vec2(x*.7+wander*.4+seed,run*1.1+sheet*.3)).w;
  float body=broad*.58+strand*.32+thread*.1+.16*(1.-vJet.x*vJet.x)-.05, torn=smoothstep(-.1,.9,vSheet.y), hold=smoothstep(1.,.62-.3*torn,abs(vJet.x)+(broad-.5)*.75*(.3+torn)+(strand-.5)*.5*(.4+torn))*smoothstep(0.,.2,vSheet.y+(strand-.5)*.12);
  float back=smoothstep(mix(-.5,.24,torn*(1.-burst*.7)),mix(-.2,.46,torn),body), front=smoothstep(.44-burst*.16,.66-burst*.1,body+(lace-.4)*.3)*max(torn,burst);
  float white=clamp(torn*(.5+(body-.45)*1.9+lace*.3)+burst*.65+sheet*.15,0.,1.); float relief=clamp(.74+(strand-.45)*(.4+.8*torn)+(thread-.5)*.8*torn,.4,1.25);
  vec3 color=mix(mix(vec3(.1,.105,.085),vec3(.27,.29,.25),mix(broad,strand,torn)),mix(vec3(.42,.45,.44),vec3(.95,.98,.98),white),max(white,torn*.75))*(ambient+findMoonlight(bounced.a)*max(white*white*1.6,torn*.35))*relief;
  gl_FragColor=vec4(applyFog(color,vWorld,cameraPosition,bounced.a),clamp(mix(back*.96,front*.9,sheet)*hold,0.,1.)); }`;

/// Замість завіси — кілька струменів між каменями; кожен падає за законом падіння, бʼється об уступи й біжить кручею.
export function planFall(node: WaterNode, ground: Ground): FallPlan {
  const dice = createDice(hashText(node.id));
  const [width, height] = [node.size[0] / 1000, node.size[1] / 1000];
  const findWall: FindWall = (x, z) => {
    const { x: atX, z: atZ } = findPlace(node, x, z);
    return (ground.findHeight(atX, atZ) ?? -Infinity) - node.at[1] / 1000;
  };
  const opening = findOpening(width, height, findWall);
  const slots = splitWidth(opening, dice);
  const jets = slots.map((slot) => dropJet(slot, height, findWall, dice));
  const stones = [...blockLip(slots, width, height, findWall, dice), ...jets.flatMap(({ strikes }) => strikes.map((strike) => layLedge(strike, findWall, dice))), ...pileFeet(jets, width, node, ground, dice)];
  return { node, jets, stones: stones.map((stone) => putInWorld(node, stone)), film: hugRock(opening, height, findWall) };
}

/// Частина порога, під якою справді урвище: на пологих боках ущелини струменям нема де падати.
function findOpening(width: number, height: number, findWall: FindWall): [from: number, to: number] {
  const steps = Array.from({ length: Math.ceil(width / 0.25) + 1 }, (_, index) => Math.min(width / 2, index * 0.25 - width / 2));
  const open = steps.filter((x) => findWall(x, FARTHEST_FOOT) < height * 0.2);
  return open.length > 2 ? [open[0], open[open.length - 1]] : [-width / 2, width / 2];
}

/// Між струменями вода не падає, а стікає каменем: кожна смужка плівки йде вниз просто по рельєфу.
function hugRock([from, to]: [from: number, to: number], height: number, findWall: FindWall): Point[][] {
  const count = Math.max(2, Math.ceil((to - from) / 0.45));
  return Array.from({ length: count + 1 }, (_, column) => {
    const x = from + ((to - from) * column) / count;
    const start = Math.min(height, Math.max(0.1, findWall(x, LIP + 0.3) + FILM_OFF));
    let z = LIP;
    return Array.from({ length: FILM_ROWS + 1 }, (_, row): Point => {
      const y = start * (1 - row / FILM_ROWS);
      while (z < FARTHEST_FOOT + 2 && findWall(x, z) + FILM_OFF > y) z += 0.05;
      return [x, y, z];
    });
  });
}

/// Головний струмінь несе половину річки, бічні тонкі; між ними мокрий камінь.
function splitWidth([start, end]: [from: number, to: number], dice: Dice): Slot[] {
  const width = end - start;
  const count = width < 2.2 ? 1 : width < 4 ? 2 : width < 9 ? 3 : 4;
  if (count === 1) return [{ x: (start + end) / 2, wide: width * 0.7, share: 1 }];
  const main = Math.floor(dice.roll() * count);
  const wides = Array.from({ length: count }, (_, index) => width * (index === main ? dice.between(0.47, 0.54) : dice.between(0.065, 0.1)));
  const gaps = Array.from({ length: count + 1 }, (_, index) => dice.between(0.7, 1.3) * (index % count ? 1 : 0.6));
  const room = (width - wides.reduce((sum, wide) => sum + wide, 0)) / gaps.reduce((sum, gap) => sum + gap, 0);
  let from = start;
  return wides.map((wide, index) => {
    from += gaps[index] * room + wide;
    return { x: from - wide / 2, wide, share: index === main ? 1 : 0.4 };
  });
}

function dropJet({ x: startX, wide: startWide, share }: Slot, height: number, findWall: FindWall, dice: Dice): Jet {
  const ledges = (height > 4 ? [dice.between(0.6, 0.78), dice.between(0.26, 0.46)] : height > 1.4 ? [dice.between(0.4, 0.6)] : []).map((part) => part * height);
  const [path, strikes]: Step[][] = [[], []];
  let [x, y, z, wide, burst, fall, speed, drift] = [startX, height + 0.08, LIP, startWide, 0, 0, 1.7, 0];
  const strike = () => {
    if (burst < 0.5) strikes.push({ x, y, z, wide, burst: 1 });
    [burst, fall, speed, drift, wide] = [1, Math.min(fall, 0.4), dice.between(1.3, 2), dice.between(-0.9, 0.9) * (share < 1 ? 1 : 0.4), Math.min(startWide * (share < 1 ? 1.7 : 1.12), wide * dice.between(1.2, 1.5))];
  };
  for (let tick = 0; tick < 600 && y > 0; tick += 1) {
    path.push({ x, y, z, wide, burst });
    fall = Math.min(9, fall + GRAVITY * TICK);
    [y, z, x] = [y - fall * TICK, z + speed * TICK, x + drift * TICK];
    [burst, drift] = [burst * Math.exp(-fall * TICK * 0.9), drift * 0.97];
    wide += (startWide * ((share < 1 ? 0.65 : 0.86) + 0.25 * burst) - wide) * Math.min(1, fall * TICK * 0.5);
    if (y < ledges[0]) { ledges.shift(); if (findRock(findWall, x, y, z) !== null) strike(); }
    if (findWall(x, z) + OFF_WALL <= y || y > height - 0.2) continue;
    if (fall > 3) strike();
    fall = Math.min(fall, 4.5);
    for (let push = 0; push < 60 && findWall(x, z) + OFF_WALL > y; push += 1) z += 0.05;
  }
  const foot = { x, y: 0, z, wide: wide * 1.25, burst: 1 };
  path.push(foot);
  return { path: spreadSteps(path), strikes, foot, power: share, seed: dice.roll() };
}

/// Скеля позаду струменя на цій висоті, якщо вона близько.
function findRock(findWall: FindWall, x: number, y: number, z: number): number | null {
  for (let back = 0; back <= 1.4; back += 0.1) if (findWall(x, z - back) >= y - 0.1) return z - back;
  return null;
}

function spreadSteps(path: Step[]): Step[] {
  const along = path.reduce<number[]>((sums, step, index) => [...sums, index ? sums[index - 1] + Math.hypot(step.x - path[index - 1].x, step.y - path[index - 1].y, step.z - path[index - 1].z) : 0], []);
  let from = 1;
  return Array.from({ length: ROWS + 1 }, (_, row) => {
    const goal = (row / ROWS) * along[along.length - 1];
    while (from < path.length - 1 && along[from] < goal) from += 1;
    const share = Math.min(1, Math.max(0, (goal - along[from - 1]) / Math.max(1e-6, along[from] - along[from - 1])));
    const mix = (key: keyof Step) => path[from - 1][key] + (path[from][key] - path[from - 1][key]) * share;
    return { x: mix("x"), y: mix("y"), z: mix("z"), wide: mix("wide"), burst: mix("burst") };
  });
}

const paintWet = (dice: Dice) => mixTint([0.4, 0.41, 0.4], dice.between(0.75, 1.15));
const shape = (dice: Dice) => ({ yaw: dice.between(-0.5, 0.5), lean: dice.between(-0.2, 0.2), moss: 0.04, tint: paintWet(dice), seed: dice.roll() * 1e6 });

/// Брили на порозі: саме вони ділять воду на струмені.
function blockLip(slots: Slot[], width: number, height: number, findWall: FindWall, dice: Dice): Stone[] {
  const edges = [-width / 2, ...slots.flatMap(({ x, wide }) => [x - wide / 2, x + wide / 2]), width / 2];
  return Array.from({ length: edges.length / 2 }, (_, index) => [edges[index * 2], edges[index * 2 + 1]]).flatMap(([from, to]) => {
    const [x, bed] = [(from + to) / 2, findWall((from + to) / 2, LIP + 0.4)];
    if (to - from < 0.4 || bed < height - 2.8) return [];
    const [top, wide] = [height + dice.between(-0.04, 0.12), (to - from) * 1.35];
    const high = Math.min(top - Math.min(bed, height - 0.6) + 0.3, wide * dice.between(0.6, 0.85));
    return [{ at: [x, top - high / 2, LIP + dice.between(-0.2, 0.15)], size: [wide, high, dice.between(1, 1.4)], ...shape(dice) } satisfies Stone];
  });
}

function layLedge({ x, y, z, wide }: Step, findWall: FindWall, dice: Dice): Stone {
  const rock = findRock(findWall, x, y - 0.3, z) ?? z - 0.6;
  const high = dice.between(0.35, 0.6);
  return { at: [x + dice.between(-0.2, 0.2), y - high * 0.62, (rock + z) / 2 - 0.15], size: [wide * dice.between(1.1, 1.5), high, Math.max(0.8, (z - rock) * 1.7 + 0.5)], ...shape(dice) };
}

/// Брили в плесі стоять між підніжжями струменів, а не під ними.
function pileFeet(jets: Jet[], width: number, node: WaterNode, ground: Ground, dice: Dice): Stone[] {
  const isUnderJet = (x: number, z: number) => jets.some(({ foot }) => Math.abs(foot.x - x) < foot.wide * 0.6 + 0.2 && Math.abs(foot.z - z) < 0.9);
  return repeatPick(Math.round(width * 1.6), () => {
    const near = jets[Math.floor(dice.roll() * jets.length)].foot;
    const [x, z] = [(dice.roll() - 0.5) * width * 1.05, near.z + dice.between(-0.6, 2.2)];
    const spot = findPlace(node, x, z);
    const bank = readBank(ground, node.at[1] / 1000, spot.x, spot.z);
    if (!bank || bank.depth < -0.6 || isUnderJet(x, z)) return null;
    const wide = 0.45 + dice.roll() ** 1.6 * 1.3;
    const [top, high] = [Math.min(findTopLimit(bank), wide * 0.5) - dice.roll() * 0.12, wide * dice.between(0.8, 1.1)];
    return { at: [x, top - high / 2, z], size: [wide, high, wide * dice.between(0.7, 1.1)], ...shape(dice) } satisfies Stone;
  });
}

const repeatPick = (count: number, pick: () => Stone | null) => Array.from({ length: count }, pick).filter((stone) => stone !== null);

function findPlace(node: WaterNode, x: number, z: number) {
  const flat = rotateFlat(x, z, node.yaw);
  return { x: node.at[0] / 1000 + flat.x, z: node.at[2] / 1000 + flat.z };
}

function putInWorld(node: WaterNode, stone: Stone): Stone {
  const { x, z } = findPlace(node, stone.at[0], stone.at[2]);
  return { ...stone, at: [x, node.at[1] / 1000 + stone.at[1], z], yaw: stone.yaw + (node.yaw * Math.PI) / 180 };
}

type Vertex = { at: Point; sheet: [number, number, number, number]; jet: [side: number, burst: number, seed: number] };

/// Плівка на скелі, два шари на струмінь — вигнуте тіло води й рвана піна попереду — і бурун під ним.
export function buildJets({ jets, film }: FallPlan, isLight = false): BufferGeometry {
  const layers: Vertex[][][] = [film[0].map((_, row) => film.map((column, index): Vertex => ({ at: column[row], sheet: [column[row][0], column[0][1] - column[row][1], 0, FILM], jet: [(index / (film.length - 1)) * 2 - 1, 0, 0.37] })))];
  for (const { path: steps, foot, seed } of jets) {
    const path = isLight ? steps.filter((_, row) => row % 2 === 0) : steps;
    const columns = path[0].wide > 1.6 && !isLight ? MANY_COLUMNS : FEW_COLUMNS;
    const sides = Array.from({ length: columns + 1 }, (_, column) => (column / columns) * 2 - 1);
    for (const sheet of [BODY, FROTH])
      layers.push(path.map((step, row) => sides.map((side) => {
        const half = (step.wide / 2) * (sheet ? 1.12 : 1);
        const swell = (1 - side * side) * Math.min(0.35, half * 0.5) + Math.sin(side * half * 3.1 + seed * 40 + step.y * 1.6) * 0.09 * Math.min(1, half);
        return { at: [step.x + side * half, step.y + sheet * 0.02, step.z + swell * Math.min(1, (path[0].y - step.y) * 2) + sheet * 0.09], sheet: [side * half, path[0].y - step.y, 1 - step.y / path[0].y, sheet], jet: [side, step.burst, seed] };
      })));
    layers.push(raiseRoll(foot, seed));
  }
  return weaveLayers(layers);
}

/// Вода під струменем здіймається валом і розходиться вниз за течією.
function raiseRoll({ x, z, wide }: Step, seed: number): Vertex[][] {
  const [half, long] = [wide * 0.62 + 0.35, 1.2 + wide * 0.35];
  return Array.from({ length: 7 }, (_, row) => Array.from({ length: 9 }, (_, column): Vertex => {
    const [along, side] = [row / 6, column / 4 - 1];
    const high = 0.34 * Math.min(1, wide) * Math.sin(Math.PI * Math.min(1, along * 1.5 + 0.12)) * (1 - side * side) * (along > 0.6 ? 0.5 : 1);
    return { at: [x + side * half * (0.8 + along * 0.4), 0.03 + Math.max(0, high), z - 0.45 + along * long], sheet: [side * half, along * long, long, ROLL], jet: [side, 1, seed] };
  }));
}

export function weaveLayers(layers: readonly Vertex[][][]): BufferGeometry {
  const [positions, sheets, sides, index]: number[][] = [[], [], [], []];
  for (const rows of layers)
    rows.forEach((vertices, row) => vertices.forEach(({ at, sheet, jet }, column) => {
      positions.push(...at);
      sheets.push(...sheet);
      sides.push(...jet);
      if (!row || !column) return;
      const [here, across] = [positions.length / 3 - 1, vertices.length];
      index.push(here, here - across - 1, here - 1, here, here - across, here - across - 1);
    }));
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("sheet", new BufferAttribute(new Float32Array(sheets), 4));
  geometry.setAttribute("jet", new BufferAttribute(new Float32Array(sides), 3));
  geometry.setIndex(index);
  return geometry;
}
