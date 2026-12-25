import { CanvasTexture, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Vector3 } from "three";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";

const CAPACITY = 24;
const SYLLABLES = ["ха", "пф", "бе", "ну", "фе", "хи", "тю", "гм"] as const;
const CELL = 128;
export type Word = { at: Vector3; way: readonly [number, number, number]; bornAt: number; lasts: number; size: number; tilt: number; syllable: number; breaksAt: number };

/// Уламки складів: літера тріскає навпіл по косій, половинки розходяться.
export class EffectWords extends InstancedLayer<"iFrom" | "iWay" | "iLook" | "iCore" | "iEdge"> {
  private readonly glyphs: CanvasTexture;

  constructor(clock: EffectClock) {
    const glyphs = paintSyllables();
    super(CAPACITY, ["iFrom", "iWay", "iLook", "iCore", "iEdge"], [{ shape: new PlaneGeometry(1, 1), order: 34, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { uNow: clock.now, uGlyphs: { value: glyphs } }, vertexShader: VERTEX, fragmentShader: FRAGMENT }]);
    this.glyphs = glyphs;
  }

  say({ at, way, bornAt, lasts, size, tilt, syllable, breaksAt }: Word, core: Color, edge: Color) {
    this.add({ iFrom: [at.x, at.y, at.z, bornAt], iWay: [...way, lasts], iLook: [size, tilt, syllable % SYLLABLES.length, breaksAt], iCore: [core.r, core.g, core.b, 0], iEdge: [edge.r, edge.g, edge.b, 0] });
  }

  dispose() {
    super.dispose();
    this.glyphs.dispose();
  }
}

function paintSyllables() {
  const canvas = Object.assign(document.createElement("canvas"), { width: CELL * 4, height: CELL * 2 });
  const pen = canvas.getContext("2d")!;
  Object.assign(pen, { font: `italic 700 ${CELL * 0.62}px Georgia, serif`, textAlign: "center", textBaseline: "middle", fillStyle: "#fff", shadowColor: "#fff", shadowBlur: CELL * 0.14 });
  SYLLABLES.forEach((text, index) => pen.fillText(text, ((index % 4) + 0.5) * CELL, (Math.floor(index / 4) + 0.47) * CELL));
  const texture = new CanvasTexture(canvas);
  texture.generateMipmaps = true;
  return texture;
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iWay,iLook,iCore,iEdge; varying vec2 vAt; varying vec3 vCore,vEdge; varying vec3 vTime;
void main(){
  float age=uNow-iFrom.w; float life=age/iWay.w; if(age<0.||life>=1.||iWay.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float snap=1.-exp(-age*16.)*cos(age*18.); float torn=max(life-iLook.w,0.)/max(1.-iLook.w,.001); float turn=iLook.y+torn*.25*sign(iLook.y); vec2 spin=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*position.xy*iLook.x*1.5*snap; vec3 at=iFrom.xyz+iWay.xyz*(1.-exp(-age*3.5))/3.5-vec3(0.,torn*torn*.22,0.);
  vAt=position.xy; vCore=iCore.rgb; vEdge=iEdge.rgb; vTime=vec3(life,torn,iLook.z); vec4 seen=viewMatrix*vec4(at,1.); seen.xy+=spin; seen.z+=.12; gl_Position=projectionMatrix*seen; }`;

const FRAGMENT = /* glsl */ `uniform sampler2D uGlyphs; varying vec2 vAt; varying vec3 vCore,vEdge; varying vec3 vTime;
float readGlyph(vec2 at){ vec2 p=at/1.12+.5; if(p.x<0.||p.y<0.||p.x>1.||p.y>1.) return 0.; float cell=floor(vTime.z+.5); return texture2D(uGlyphs,(vec2(mod(cell,4.),1.-floor(cell/4.))+p)/vec2(4.,2.)).a; }
void main(){
  float jag=.035*sign(sin(vAt.x*34.)); float cut=dot(vAt,normalize(vec2(-.42,1.)))+jag; float half2=cut>0.?1.:-1.; vec2 slide=vec2(.13,.07)*vTime.y*half2; vec2 source=vAt-slide; float home=dot(source,normalize(vec2(-.42,1.)))+.035*sign(sin(source.x*34.)); float glyph=home*half2>vTime.y*.012?readGlyph(source):0.;
  float body=smoothstep(.72,.95,glyph); float halo=smoothstep(.02,.45,glyph); float fade=1.-smoothstep(.55,1.,vTime.x); float seam=smoothstep(.05,0.,abs(home))*body*smoothstep(0.,.1,vTime.y)*(1.-vTime.y); gl_FragColor=vec4((vEdge*halo*.45*(1.-body)+mix(vEdge,vCore,.75)*body*1.15+vCore*seam*1.6)*fade,max(body*.85,halo*.7)*fade); }`;
