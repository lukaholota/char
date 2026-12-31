import { CanvasTexture, CustomBlending, type Data3DTexture, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Vector3 } from "three";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";

const CAPACITY = 24;
const SPOKEN = ["ха", "пф", "бе", "ну", "фе", "хи", "тю", "гм"];
/// Після вигуків в атласі клітинка без знака: клапоть подиху.
export const SPOKEN_CELLS = SPOKEN.length;
export const BREATH_CELL = SPOKEN.length;
/// За подихом дві клітинки з письмом: заплутане чуже й рівне, яке вже читається.
export const FOREIGN_CELL = BREATH_CELL + 1;
export const EVEN_CELL = BREATH_CELL + 2;
const BREATH_PUFFS = [[0.34, 0.6, 0.22], [0.5, 0.5, 0.25], [0.66, 0.42, 0.17]] as const;
const CELL = 128;
export type Word = { at: Vector3; way: readonly [number, number, number]; bornAt: number; lasts: number; size: number; tilt: number; syllable: number; breaksAt: number };

/// Видих, у якому ледь угадується склад: шум роз’їдає його на пару, а зламаний ще й розходиться навпіл по косій.
export class EffectWords extends InstancedLayer<"iFrom" | "iWay" | "iLook" | "iCore" | "iEdge"> {
  private readonly glyphs: CanvasTexture;

  constructor(clock: EffectClock, noise: Data3DTexture) {
    const glyphs = paintSyllables();
    super(CAPACITY, ["iFrom", "iWay", "iLook", "iCore", "iEdge"], [{ shape: new PlaneGeometry(1, 1), order: 34, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { uNow: clock.now, uGlyphs: { value: glyphs }, uNoise: { value: noise } }, vertexShader: VERTEX, fragmentShader: FRAGMENT }]);
    this.glyphs = glyphs;
  }

  say({ at, way, bornAt, lasts, size, tilt, syllable, breaksAt }: Word, core: Color, edge: Color) {
    this.add({ iFrom: [at.x, at.y, at.z, bornAt], iWay: [...way, lasts], iLook: [size, tilt, syllable % (EVEN_CELL + 1), breaksAt], iCore: [core.r, core.g, core.b, 0], iEdge: [edge.r, edge.g, edge.b, 0] });
  }

  dispose() {
    super.dispose();
    this.glyphs.dispose();
  }
}

function paintSyllables() {
  const canvas = Object.assign(document.createElement("canvas"), { width: CELL * 4, height: CELL * 3 });
  const pen = canvas.getContext("2d")!;
  Object.assign(pen, { font: `italic 700 ${CELL * 0.62}px Georgia, serif`, textAlign: "center", textBaseline: "middle", fillStyle: "#fff", shadowColor: "#fff", shadowBlur: CELL * 0.14 });
  SPOKEN.forEach((text, index) => pen.fillText(text, ((index % 4) + 0.5) * CELL, (Math.floor(index / 4) + 0.47) * CELL));
  paintBreath(pen, ...findCellCorner(BREATH_CELL));
  Object.assign(pen, { strokeStyle: "#fff", lineCap: "round", lineJoin: "round", lineWidth: CELL * 0.036, shadowBlur: CELL * 0.05, shadowColor: "#fff" });
  paintForeignWriting(pen, ...findCellCorner(FOREIGN_CELL));
  paintEvenWriting(pen, ...findCellCorner(EVEN_CELL));
  const texture = new CanvasTexture(canvas);
  texture.generateMipmaps = true;
  return texture;
}

const findCellCorner = (cell: number): [number, number] => [(cell % 4) * CELL, Math.floor(cell / 4) * CELL];

/// Знак — ламана в клітинці 1×1: нуль — рядок, мінус — вгору.
const FOREIGN_LETTERS = [
  [[0, 0], [0.3, -1], [0.6, -0.4], [1, -0.7]],
  [[0.1, -0.6], [0.8, -0.9], [0.4, 0], [1, 0.3]],
  [[0, -0.2], [0.5, -1.5], [0.5, 0], [1, -0.5]],
  [[0.9, -0.9], [0.1, -0.5], [0.9, 0], [0.3, 0.45]],
  [[0, -0.9], [1, -0.8], [0.2, 0]],
] as const;
const EVEN_LETTERS = [
  [[0.1, -1], [0.1, 0], [0.8, 0]],
  [[0.8, -0.7], [0.1, -0.5], [0.1, -0.1], [0.8, 0]],
  [[0.1, 0], [0.1, -0.7], [0.8, -0.7], [0.8, 0]],
  [[0.1, -0.7], [0.1, 0], [0.8, -0.1], [0.8, -0.7]],
  [[0.1, -1.4], [0.1, 0], [0.8, -0.35], [0.1, -0.65]],
] as const;

function paintForeignWriting(pen: CanvasRenderingContext2D, left: number, top: number) {
  for (let place = 0; place < 9; place += 1) {
    const baseline = top + CELL * (0.56 + Math.sin(place * 1.7) * 0.05);
    paintLetter(pen, FOREIGN_LETTERS[(place * 3) % FOREIGN_LETTERS.length], left + CELL * (0.09 + place * 0.092), baseline, CELL * 0.085, CELL * 0.16);
    if (place % 3 === 1) pen.fillRect(left + CELL * (0.12 + place * 0.092), baseline - CELL * 0.29, CELL * 0.03, CELL * 0.03);
  }
}

function paintEvenWriting(pen: CanvasRenderingContext2D, left: number, top: number) {
  for (const place of [0, 1, 2, 4, 5, 6, 7]) paintLetter(pen, EVEN_LETTERS[(place * 2) % EVEN_LETTERS.length], left + CELL * (0.09 + place * 0.104), top + CELL * 0.56, CELL * 0.09, CELL * 0.14);
}

function paintLetter(pen: CanvasRenderingContext2D, spots: readonly (readonly [number, number])[], left: number, baseline: number, width: number, height: number) {
  pen.beginPath();
  spots.forEach(([x, y], index) => (index ? pen.lineTo : pen.moveTo).call(pen, left + x * width, baseline + y * height));
  pen.stroke();
}

function paintBreath(pen: CanvasRenderingContext2D, left: number, top: number) {
  pen.shadowBlur = 0;
  for (const [x, y, radius] of BREATH_PUFFS) {
    const [atX, atY] = [left + x * CELL, top + y * CELL];
    const soft = pen.createRadialGradient(atX, atY, 0, atX, atY, radius * CELL);
    soft?.addColorStop(0, "rgba(255,255,255,0.9)");
    soft?.addColorStop(1, "rgba(255,255,255,0)");
    pen.fillStyle = soft;
    pen.fillRect(left, top, CELL, CELL);
  }
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iWay,iLook,iCore,iEdge; varying vec2 vAt; varying vec3 vCore,vEdge; varying vec3 vTime;
void main(){
  float age=uNow-iFrom.w; float life=age/iWay.w; if(age<0.||life>=1.||iWay.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float snap=1.-exp(-age*9.); float inhaled=1.-step(.5,abs(iLook.z-${BREATH_CELL}.)); float torn=max(life-iLook.w,0.)/max(1.-iLook.w,.001); float turn=iLook.y+torn*.25*sign(iLook.y); vec2 spin=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*position.xy*iLook.x*1.5*mix(mix(.7,1.25,life),mix(1.15,.3,life),inhaled)*(.6+.4*snap); vec3 at=iFrom.xyz+iWay.xyz*mix(1.-exp(-age*3.5),life*life,inhaled)/3.5-vec3(0.,torn*torn*.22,0.);
  vAt=position.xy; vCore=iCore.rgb; vEdge=iEdge.rgb; vTime=vec3(life,torn,iLook.z); vec4 seen=viewMatrix*vec4(at,1.); seen.xy+=spin; seen.z+=.12; gl_Position=projectionMatrix*seen; }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; uniform sampler2D uGlyphs; uniform sampler3D uNoise; varying vec2 vAt; varying vec3 vCore,vEdge; varying vec3 vTime;
float readGlyph(vec2 at){ vec2 p=at/1.12+.5; if(p.x<0.||p.y<0.||p.x>1.||p.y>1.) return 0.; float cell=floor(vTime.z+.5); return texture2D(uGlyphs,(vec2(mod(cell,4.),2.-floor(cell/4.))+p)/vec2(4.,3.)).a; }
void main(){
  float jag=.035*sign(sin(vAt.x*34.)); float cut=dot(vAt,normalize(vec2(-.42,1.)))+jag; float half2=cut>0.?1.:-1.; vec2 slide=vec2(.13,.07)*vTime.y*half2; vec2 source=vAt-slide; float home=dot(source,normalize(vec2(-.42,1.)))+.035*sign(sin(source.x*34.)); float glyph=home*half2>vTime.y*.012?readGlyph(source):0.;
  vec2 grain=texture(uNoise,vec3(vAt*vec2(.34,.26)-vec2(0.,vTime.x*.3),vTime.z*.37+vTime.x*.25)).rg; float eaten=smoothstep(.45,1.,vTime.x)*1.1; float ink=smoothstep(.7,.95,glyph)*smoothstep(eaten-.2,eaten+.1,.3+grain.g*.9); float breath=smoothstep(.02,.8,readGlyph(source*.86+(grain-.45)*.3))*smoothstep(.3,.65,grain.r+.12)*(1.-length(vAt)*1.3);
  float fade=smoothstep(0.,.12,vTime.x)*(1.-smoothstep(.6,1.,vTime.x));
  if(abs(vTime.z-${BREATH_CELL}.)<.5){ float puff=readGlyph(vAt+(grain-.45)*.5)*smoothstep(.25,.75,grain.r+.1)*smoothstep(0.,.2,vTime.x)*(1.-smoothstep(.75,1.,vTime.x)); gl_FragColor=vec4(vCore*puff*.5,puff*.35); return; } if(vTime.z>${BREATH_CELL}.5){ float drawn=readGlyph(vAt); float line=smoothstep(.45,.85,drawn); float halo=smoothstep(.02,.45,drawn)*(1.-line); gl_FragColor=vec4((vCore*line+vEdge*halo*.15)*fade,max(line*.95,halo*.45)*fade); return; } float smoke=max(breath,0.)*(1.-ink); float rim=smoothstep(.02,.45,glyph)*(1.-ink); gl_FragColor=vec4((mix(vEdge,vCore,.75)*ink+vEdge*(smoke*.4+rim*.12))*fade,max(ink*.88,max(rim*.7,smoke*.3))*fade); }`;
