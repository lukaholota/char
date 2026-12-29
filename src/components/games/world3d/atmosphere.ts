import { BackSide, Color, DirectionalLight, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type WebGLRenderer, type WebGLRenderTarget } from "three";
import type { WorldSettings } from "@/rules/world3d/nodes";
import { buildShadowMap } from "./shadow-map";
import type { SharedUniforms } from "./world-material";

type Tone = { at: number; zenith: Triple; horizon: Triple; glow: Triple; sun: Triple; power: number; ambient: number };
type Triple = readonly [number, number, number];

/// Ключові стани неба за висотою сонця в градусах; між ними — плавний перехід.
const TONES: readonly Tone[] = [
  { at: -14, zenith: [0.016, 0.03, 0.084], horizon: [0.038, 0.07, 0.158], glow: [0.03, 0.045, 0.09], sun: [0.42, 0.56, 1], power: 2, ambient: 1.8 },
  { at: -4, zenith: [0.03, 0.05, 0.13], horizon: [0.24, 0.17, 0.2], glow: [0.75, 0.28, 0.14], sun: [0.5, 0.55, 0.95], power: 0.45, ambient: 1.25 },
  { at: 2, zenith: [0.075, 0.12, 0.27], horizon: [0.56, 0.34, 0.27], glow: [1.5, 0.58, 0.2], sun: [1, 0.42, 0.17], power: 1.5, ambient: 1.75 },
  { at: 12, zenith: [0.15, 0.26, 0.52], horizon: [0.76, 0.62, 0.53], glow: [1.45, 0.8, 0.38], sun: [1, 0.62, 0.34], power: 5.2, ambient: 1.7 },
  { at: 32, zenith: [0.17, 0.4, 0.92], horizon: [0.76, 0.98, 1.2], glow: [1, 0.86, 0.66], sun: [1, 0.88, 0.72], power: 8, ambient: 0.8 },
  { at: 62, zenith: [0.15, 0.4, 1], horizon: [0.76, 1.02, 1.28], glow: [0.9, 0.86, 0.76], sun: [1, 0.95, 0.87], power: 9.5, ambient: 0.8 },
];
const VEILS = { clear: 0.12, rain: 0.6, snow: 0.7, fog: 0.92, ash: 0.85 } as const;
const DENSITIES = { clear: 0.0014, rain: 0.0042, snow: 0.009, fog: 0.034, ash: 0.019 } as const;

/// Опівдні сонце не стає в зеніт: прямовисне світло ховає тінь під предметом, і лука згори пласка.
const SUN_TOP = 50;
/// Тепле світло, відбите від землі: воно підсвічує стіни в тіні знизу. Без нього вони сіріють від самого лише синього неба.
const GROUND_TONE = [0.75, 0.645, 0.51] as const;
/// Далина печери холодна: тепле полумʼя тоді має проти чого горіти.
const CAVE_AIR = { density: 0.035, tone: [3, 4.1, 4.5] } as const;
const CAVE_CALM = 0.75;
/// Відсвіт під землею: форму зали видно й без ламп. Згори він сильніший за бічний, тож підлога й уступи світліші за підніжжя стін.
const CAVE_FILL = { zenith: [0.045, 0.053, 0.068], horizon: [0.03, 0.036, 0.045] } as const;
const DAY_CALM = 0.42;

export const mixTriple = (a: Triple, b: Triple, share: number): Triple => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share];
export const readGrey = ([red, green, blue]: Triple) => red * 0.3 + green * 0.55 + blue * 0.15;

export type Sky = Tone & { way: Vector3; veil: number; density: number; isNight: boolean };

export function findSky({ hour, weather, isUnderground }: WorldSettings): Sky {
  /// Під землею ні години, ні погоди не видно: печера опівночі світла так само, як опівдні.
  const share = isUnderground ? 0.5 : (hour - 6) / 13.2;
  const isNight = share < -0.03 || share > 1.03;
  const elevation = share >= 0 && share <= 1 ? Math.sin(share * Math.PI) * SUN_TOP : -Math.min(14, 13 * Math.min(Math.abs(share < 0 ? share : share - 1), 0.5) * 6);
  const upper = Math.max(1, TONES.findIndex(({ at }) => at >= elevation));
  const [low, high] = [TONES[upper - 1], TONES[upper]];
  const blend = Math.min(1, Math.max(0, (elevation - low.at) / (high.at - low.at)));
  const veil = VEILS[isUnderground ? "clear" : weather];
  const tone = (key: "zenith" | "horizon" | "glow" | "sun") => mixTriple(low[key], high[key], blend);
  const height = ((isNight ? 46 : Math.max(9, elevation)) * Math.PI) / 180;
  const turn = isNight ? 2.2 : Math.PI * (0.12 + 0.76 * Math.min(1, Math.max(0, share)));
  const cloud = (color: Triple): Triple => {
    const grey = readGrey(color);
    const dust: Triple = weather === "ash" ? [grey * 1.15, grey * 0.8, grey * 0.62] : [grey * 0.8, grey * 0.94, grey * 1.16];
    return mixTriple(color, dust, veil * 0.72);
  };
  return {
    at: elevation, zenith: cloud(tone("zenith")), horizon: cloud(tone("horizon")), glow: mixTriple(tone("glow"), cloud(tone("horizon")), veil * 0.45), sun: mixTriple(tone("sun"), [0.72, 0.8, 0.95], veil * 0.22),
    power: isUnderground ? 0 : (low.power + (high.power - low.power) * blend) * (1 - veil * 0.3), ambient: low.ambient + (high.ambient - low.ambient) * blend,
    way: new Vector3(Math.cos(turn) * Math.cos(height), Math.sin(height), Math.sin(turn) * Math.cos(height) * 0.92).normalize(), veil, density: isUnderground ? CAVE_AIR.density : DENSITIES[weather], isNight,
  };
}

const SKY_FRAGMENT = /* glsl */ `
varying vec3 vWay; uniform vec3 uZenith,uHorizon,uGlow,uSunTone,uSunWay,uGround; uniform float uVeil,uTime,uNight,uDisc;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=noise(p)*a; p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
void main(){
  vec3 way=normalize(vWay); float up=max(way.y,0.); float toSun=max(dot(way,uSunWay),0.);
  vec3 color=mix(uHorizon,uZenith,pow(up,.52)); float low=exp(-up*5.);
  float heavy=uDisc*smoothstep(.12,.5,uVeil), bare=1.-heavy;
  color+=uGlow*(pow(toSun,5.)*.34*low+pow(toSun,40.)*.35*(1.-uVeil*.8));
  color+=uSunTone*uDisc*smoothstep(.99955,.99985,toSun)*(1.-uVeil)*26.*bare;
  if(uNight>0.){ vec2 cell=way.xz/(way.y+.35)*90.; vec2 home=floor(cell); vec2 shift=vec2(hash(home+7.),hash(home+13.))*.6+.2; float star=pow(hash(home),200.)*(.25+3.*pow(hash(home+3.),5.))*smoothstep(1.5,.4,length((fract(cell)-shift)/fwidth(cell))); color+=mix(vec3(1.,.86,.7),vec3(.7,.85,1.),hash(home+5.))*star*uNight*smoothstep(.04,.22,way.y)*(1.-uVeil)*2.5*bare; }
  if(way.y>.01){
    vec2 at=way.xz/(way.y+.16)*1.25+vec2(uTime*.004,uTime*.0017); float body=fbm(at+fbm(at*.7)*.9); float cover=smoothstep(mix(mix(.66,.22,uVeil),.05,heavy),mix(mix(.9,.72,uVeil),.4,heavy),body);
    float edge=fbm(at+uSunWay.xz*.18+fbm(at*.7)*.9); float lit=clamp(.55+(body-edge)*2.6,0.,1.);
    vec3 cloud=mix(uZenith*.62+uHorizon*.2,uHorizon*.82+uGlow*(.1+.42*pow(toSun,3.)),lit*(1.-uVeil*.38));
    color=mix(color,mix(cloud,dot(cloud,vec3(.3,.59,.11))*vec3(.9,1.,1.16),heavy*.6),cover*smoothstep(.01,.16,way.y)*.92);
  }
  if(uDisc<.5) color=mix(uGround,color,smoothstep(-.05,.05,way.y));
  // Упакований кадр тримає 5–6 бітів дробу й відкидає решту: без цього зерна рівне небо йде смугами.
  gl_FragColor=vec4(color*(1.+hash(gl_FragCoord.xy)*vec3(.0117,.0117,.0234)),1.);
}`;

/// Небо, сонце й туман — одне джерело тону: відблиски на мокрому камені беруться з того самого неба.
export class Atmosphere {
  readonly sun = new DirectionalLight(0xffffff, 1);
  readonly dome: Mesh;
  private readonly material: ShaderMaterial;
  private environment: WebGLRenderTarget | null = null;
  private rehearsal: PMREMGenerator | null = null;
  sky: Sky | null = null;

  constructor(private readonly scene: Scene, private readonly shared: SharedUniforms, shadowSide: number) {
    this.material = new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false, fragmentShader: SKY_FRAGMENT,
      vertexShader: "varying vec3 vWay; void main(){ vWay=position; vec4 at=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.); gl_Position=at.xyww; }",
      uniforms: { uZenith: { value: new Color() }, uHorizon: { value: new Color() }, uGlow: { value: new Color() }, uSunTone: { value: new Color() }, uSunWay: shared.uSunWay, uVeil: { value: 0 }, uTime: shared.uTime, uNight: { value: 0 }, uDisc: { value: 1 }, uGround: { value: new Color() } },
    });
    this.dome = new Mesh(new SphereGeometry(1, 32, 20), this.material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 10;
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.mapSize.set(shadowSide, shadowSide);
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.035;
    scene.add(this.dome, this.sun, this.sun.target);
  }

  /// PMREM не вміє збиратися асинхронно. Той самий прохід, де замість малювання compile, лише починає збірку неба й фільтрів, а запікання бере вже готові програми.
  warm(renderer: WebGLRenderer) {
    this.rehearsal = new PMREMGenerator(new Proxy(renderer, { get: (target, key) => key === "render" ? target.compile.bind(target) : Reflect.get(target, key) }));
    this.capture(this.rehearsal).dispose();
  }

  apply(renderer: WebGLRenderer, settings: WorldSettings) {
    const sky = findSky(settings);
    this.sky = sky;
    const { uniforms } = this.material;
    const dark = settings.isUnderground ? 0.03 : 1;
    const paintSky = (calm: number) => {
      const tame = (color: Triple) => mixTriple(color, [readGrey(color) * 1.02, readGrey(color), readGrey(color) * 0.96], calm);
      uniforms.uZenith.value.setRGB(...tame(sky.zenith)).multiplyScalar(dark);
      uniforms.uHorizon.value.setRGB(...tame(sky.horizon)).multiplyScalar(dark);
    };
    uniforms.uGlow.value.setRGB(...sky.glow).multiplyScalar(dark);
    uniforms.uSunTone.value.setRGB(...sky.sun);
    uniforms.uVeil.value = sky.veil;
    uniforms.uNight.value = sky.isNight ? 1 : 0;
    this.sun.color.setRGB(...sky.sun);
    this.sun.intensity = sky.power;
    this.sun.visible = sky.power > 0;
    this.sun.shadow.radius = 1.5 + sky.veil * 3;
    this.shared.uSunWay.value.copy(sky.way);
    this.shared.uDaylight.value = settings.isUnderground ? 0 : Math.min(1, Math.max(0, (sky.at - 13) / 14)) * (1 - sky.veil * 0.4);
    this.shared.uFogNear.value.setRGB(...mixTriple(sky.horizon, sky.zenith, 0.42)).multiplyScalar(dark * (0.86 - this.shared.uDaylight.value * 0.36));
    this.shared.uFogSun.value.setRGB(...mixTriple(sky.horizon, sky.glow, 0.42)).multiplyScalar(dark * (1 - this.shared.uDaylight.value * 0.35));
    if (settings.isUnderground) this.shared.uFogNear.value.multiply(new Color(...CAVE_AIR.tone));
    this.shared.uFogDensity.value = sky.density;
    this.shared.uWet.value = settings.weather === "rain" ? 1 : 0;
    this.shared.uSnow.value = settings.weather === "snow" ? 1 : 0;
    this.shared.uWind.value.set(0.35 + settings.windPercent * 0.011, 0.12 + settings.windPercent * 0.004).multiplyScalar(0.5);
    /// Тінь заповнює спокійніший колір, ніж саме небо: чиста синь фарбує бруківку, а поруч із вогнем стає бузковою. Під землею неба немає зовсім.
    paintSky(DAY_CALM * this.shared.uDaylight.value);
    if (settings.isUnderground) { uniforms.uZenith.value.setRGB(...CAVE_FILL.zenith); uniforms.uHorizon.value.setRGB(...CAVE_FILL.horizon); }
    const sunlit = (sky.power * Math.max(0, sky.way.y) * 0.5) / (Math.PI * sky.ambient);
    uniforms.uGround.value.copy(uniforms.uHorizon.value).lerp(uniforms.uZenith.value, 0.79).add(new Color(...sky.sun).multiplyScalar(sunlit)).multiply(new Color(...GROUND_TONE));
    this.bakeEnvironment(renderer);
    paintSky(settings.isUnderground ? CAVE_CALM : 0);
    this.scene.environmentIntensity = sky.ambient;
  }

  /// Викликати, коли тінь час перемалювати: вона накриває те, що видно, і зсувається цілими текселями, щоб краї не тремтіли.
  aimSun(center: Vector3, reach: number) {
    const { shadow } = this.sun;
    const half = Math.min(72, Math.max(16, Math.ceil(reach / 6) * 6));
    const camera = shadow.camera;
    if (camera.right !== half) {
      Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 260 });
      camera.updateProjectionMatrix();
    }
    const way = this.shared.uSunWay.value;
    const right = new Vector3(0, 1, 0).cross(way).normalize();
    const up = way.clone().cross(right);
    const texel = (half * 2) / shadow.mapSize.x;
    const [alongRight, alongUp] = [Math.round(center.dot(right) / texel) * texel, Math.round(center.dot(up) / texel) * texel];
    this.sun.target.position.copy(right.multiplyScalar(alongRight)).addScaledVector(up, alongUp).addScaledVector(way, center.dot(way));
    this.sun.position.copy(this.sun.target.position).addScaledVector(way, 120);
    shadow.map ??= buildShadowMap(shadow.mapSize.x, false);
    shadow.needsUpdate = true;
  }

  dispose() {
    this.environment?.dispose();
    this.rehearsal?.dispose();
    this.dome.geometry.dispose();
    this.material.dispose();
    this.sun.dispose();
    this.sun.shadow.dispose();
  }

  private bakeEnvironment(renderer: WebGLRenderer) {
    const generator = new PMREMGenerator(renderer);
    const next = this.capture(generator);
    this.environment?.dispose();
    this.environment = next;
    this.scene.environment = next.texture;
    generator.dispose();
    this.rehearsal?.dispose();
    this.rehearsal = null;
  }

  private capture(generator: PMREMGenerator) {
    const scene = new Scene();
    this.material.uniforms.uDisc.value = 0;
    scene.add(this.dome);
    const next = generator.fromScene(scene, 0.02, 0.1, 10);
    this.scene.add(this.dome);
    this.material.uniforms.uDisc.value = 1;
    return next;
  }
}
