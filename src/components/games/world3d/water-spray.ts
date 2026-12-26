import { InstancedBufferAttribute, InstancedBufferGeometry, PlaneGeometry } from "three";
import type { PropNode, WaterNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import { createDice, hashText, type Dice } from "./mesh-writer";
import { MOONLIGHT, type FallPlan, type Jet } from "./water-fall";

const GRAVITY = 9.8;
const [MIST, CLUMP, DROP] = [0, 1, 2];
const WHEEL_RADIUS = 2.5;

/// Краплі й грудки летять за законом падіння, серпанок підіймається й несеться вітром. Спокійна вода лишає тільки серпанок.
export const SPRAY_VERTEX = /* glsl */ `attribute vec4 origin; attribute vec4 toss; varying vec2 vAt; varying vec3 vWorld; varying float vFade; varying float vSeed; varying float vKind; varying float vRise; uniform float uTime,uPace; uniform vec2 uWind;
void main(){ vKind=toss.w; vSeed=fract(float(gl_InstanceID)*.61803); float life=fract(uTime*uPace/origin.w+vSeed*7.3); float t=life*origin.w; bool isMist=vKind<.5; vAt=position.xy*2.;
  vec3 fly=toss.xyz+(isMist?vec3(0.):vec3(0.,-${GRAVITY.toFixed(1)}*t,0.)); vec3 at=origin.xyz+toss.xyz*t-(isMist?vec3(0.):vec3(0.,${(GRAVITY / 2).toFixed(1)}*t*t,0.)); at.xz+=uWind*t*(isMist?.08:.05); vWorld=at;
  vFade=(isMist?sin(life*3.1416):smoothstep(0.,.12,life)*smoothstep(1.,.75,life))*(isMist?1.:step(.5,uPace));
  vec4 eye=viewMatrix*vec4(at,1.); vec2 along=(viewMatrix*vec4(fly,0.)).xy; float pace=length(along); along=pace>.01?along/pace:vec2(0.,1.);
  if(isMist) eye.xy+=position.xy*(1.1+life*2.+vSeed*.75)*vec2(1.,mix(.3,1.,smoothstep(.1,.15,toss.y))); else if(vKind<1.5) eye.xy+=(vec2(along.y,-along.x)*position.x+along*position.y*(1.+pace*.35))*(.1+vSeed*.14+life*.22); else eye.xy+=(vec2(along.y,-along.x)*position.x+along*position.y*(1.5+pace*1.7))*(.009+vSeed*.013);
  vRise=at.y-origin.y+dot(viewMatrix[1].xyz,eye.xyz-(viewMatrix*vec4(at,1.)).xyz);
  gl_Position=projectionMatrix*eye; }`;

export const SPRAY_LOOK = /* glsl */ `varying vec2 vAt; varying vec3 vWorld; varying float vFade; varying float vSeed; varying float vKind; varying float vRise;
${MOONLIGHT}
void main(){ if(vFade<=0.) discard; float r=length(vAt); vec4 bounced=readLight(vWorld); vec3 light=uFogNear*mix(.2,1.,bounced.a)+uFogSun*.16*bounced.a+bounced.rgb*.4; light=mix(light,vec3(dot(light,vec3(.33))),.8)+findMoonlight(bounced.a);
  float seen; if(vKind<.5) seen=smoothstep(1.,.05,r)*smoothstep(.1,.9,waterNoise(vAt*1.7+vSeed*31.)*.7+waterNoise(vAt*4.1+vSeed*17.)*.45)*smoothstep(-.05,.6,vRise)*.17;
  else if(vKind<1.5) seen=smoothstep(1.,.35,r+(texture2D(uWater,vAt*.12+vSeed*5.).z-.5)*1.3)*smoothstep(.25,.75,texture2D(uWater,vAt*.17+vSeed*9.).w+.12)*.5;
  else seen=smoothstep(1.,.4,r)*.8;
  gl_FragColor=vec4(applyFog(light*mix(1.,1.05,step(.5,vKind)),vWorld,cameraPosition,bounced.a),seen*vFade); }`;

type Throw = { from: [number, number, number]; speed: [number, number, number]; kind: number; seconds: number };

/// Одна партія на всі водоспади й колеса карти, у координатах світу.
export function buildSpray(falls: readonly FallPlan[], wheels: readonly PropNode[], waters: readonly WaterNode[]): InstancedBufferGeometry | null {
  const throws = [...falls.flatMap(throwFromFall), ...wheels.flatMap((wheel) => throwFromWheel(wheel, waters))];
  if (!throws.length) return null;
  const plane = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute("position", plane.getAttribute("position"));
  geometry.setAttribute("origin", new InstancedBufferAttribute(Float32Array.from(throws.flatMap(({ from, seconds }) => [...from, seconds])), 4));
  geometry.setAttribute("toss", new InstancedBufferAttribute(Float32Array.from(throws.flatMap(({ speed, kind }) => [...speed, kind])), 4));
  geometry.instanceCount = throws.length;
  return geometry;
}

/// Пара й бризки стоять над підніжжям кожного струменя, а на уступах лише дрібно пирскає.
function throwFromFall({ node, jets }: FallPlan): Throw[] {
  const dice = createDice(hashText(node.id));
  const tall = Math.min(1, node.size[1] / 5000);
  const place = placer(node.at, node.yaw);
  return jets.flatMap((jet) => [...splashFoot(jet, tall, place, dice), ...jet.strikes.flatMap((strike) => splashLedge(strike, place, dice))]);
}

function splashFoot({ foot, power }: Jet, tall: number, place: Placer, dice: Dice): Throw[] {
  const count = power * Math.min(1.5, 0.5 + foot.wide / 3);
  const findAcross = () => foot.x + (dice.roll() - 0.5) * foot.wide;
  const mist = (): Throw => ({ from: place.spot(findAcross(), 0.2, foot.z + dice.roll() * 0.6), speed: place.turn((dice.roll() - 0.5) * 0.2, 0.15 + dice.roll() * 0.5 * tall, 0.1 + dice.roll() * 0.25), kind: MIST, seconds: 2.5 + dice.roll() * 2 });
  /// Над чашею туман розсіяний: повзе над самою водою за течією.
  const haze = (): Throw => ({ from: place.spot(foot.x + (dice.roll() - 0.5) * foot.wide * 1.3, 0.1, foot.z + dice.roll() * 1.6), speed: place.turn((dice.roll() - 0.5) * 0.15, 0.02 + dice.roll() * 0.1, 0.15 + dice.roll() * 0.25), kind: MIST, seconds: 4 + dice.roll() * 3 });
  const splash = (kind: number): Throw => {
    const up = (1 + dice.roll() * (kind === DROP ? 3.4 : 2)) * (0.4 + 0.6 * tall);
    return { from: place.spot(findAcross(), 0, foot.z - 0.2 + dice.roll() * 0.5), speed: place.turn((dice.roll() - 0.5) * 2, up, 0.2 + dice.roll() * 1.4), kind, seconds: (2 * up) / GRAVITY };
  };
  return [...repeat(14 * count, mist), ...repeat(16 * count * tall, haze), ...repeat(34 * count, () => splash(CLUMP)), ...repeat(50 * count, () => splash(DROP))];
}

function splashLedge({ x, y, z, wide }: Jet["foot"], place: Placer, dice: Dice): Throw[] {
  const spit = (kind: number): Throw => {
    const up = 0.5 + dice.roll() * (kind === DROP ? 1.8 : 1);
    return { from: place.spot(x + (dice.roll() - 0.5) * wide, y, z), speed: place.turn((dice.roll() - 0.5) * 1.8, up, 0.5 + dice.roll() * 1.2), kind, seconds: (up + Math.sqrt(up ** 2 + 2 * GRAVITY * Math.min(1.2, Math.max(0, y)))) / GRAVITY };
  };
  return [...repeat(8, () => spit(CLUMP)), ...repeat(18, () => spit(DROP))];
}

/// Лопаті бʼють по воді там, де входять, а з піднятих вода стікає назад.
function throwFromWheel(wheel: PropNode, waters: readonly WaterNode[]): Throw[] {
  const [bottom, radius] = [wheel.at[1] / 1000, WHEEL_RADIUS * wheel.scale];
  const river = waters.find((node) => node.style === "river" && isOver(node, wheel) && node.at[1] / 1000 > bottom && node.at[1] / 1000 < bottom + radius);
  if (!river) return [];
  const dice = createDice(hashText(wheel.id));
  const level = river.at[1] / 1000;
  const place = placer([wheel.at[0], river.at[1], wheel.at[2]], river.yaw);
  const hub = bottom + radius - level;
  const half = Math.sqrt(Math.max(0.1, radius ** 2 - hub ** 2));
  const splash = (kind: number): Throw => {
    const up = 0.7 + dice.roll() * (kind === DROP ? 2.2 : 1.2);
    return { from: place.spot((dice.roll() - 0.5) * wheel.scale, 0, (dice.roll() < 0.35 ? -1 : 1) * half * (0.75 + dice.roll() * 0.4)), speed: place.turn((dice.roll() - 0.5) * 1.1, up, 0.3 + dice.roll() * 1.1), kind, seconds: (2 * up) / GRAVITY };
  };
  const drip = (): Throw => {
    const turn = 0.15 + dice.roll() * 1.5;
    const up = hub - Math.cos(turn) * radius;
    return { from: place.spot((dice.roll() - 0.5) * wheel.scale, Math.max(0.05, up), Math.sin(turn) * radius * 0.97), speed: place.turn(0, 0, 0.25), kind: DROP, seconds: Math.max(0.15, Math.sqrt((2 * Math.max(0.05, up)) / GRAVITY)) };
  };
  return [...repeat(4, () => ({ ...splash(MIST), speed: place.turn(0, 0.15, 0.5), seconds: 3 })), ...repeat(26, () => splash(CLUMP)), ...repeat(50, () => splash(DROP)), ...repeat(60, drip)];
}

const repeat = (count: number, make: () => Throw) => Array.from({ length: Math.round(count) }, make);

type Placer = ReturnType<typeof placer>;
function placer(at: readonly number[], yaw: number) {
  const turn = (x: number, y: number, z: number): [number, number, number] => {
    const flat = rotateFlat(x, z, yaw);
    return [flat.x, y, flat.z];
  };
  const spot = (x: number, y: number, z: number): [number, number, number] => {
    const [turnedX, , turnedZ] = turn(x, y, z);
    return [at[0] / 1000 + turnedX, at[1] / 1000 + y, at[2] / 1000 + turnedZ];
  };
  return { turn, spot };
}

function isOver(river: WaterNode, { at }: PropNode): boolean {
  const local = rotateFlat(at[0] - river.at[0], at[2] - river.at[2], -river.yaw);
  return Math.abs(local.x) < river.size[0] / 2 + 1500 && Math.abs(local.z) < river.size[2] / 2;
}
