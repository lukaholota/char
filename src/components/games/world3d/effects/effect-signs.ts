import { Color, DataTexture, LinearFilter, RGFormat, UnsignedByteType, type IUniform } from "three";
import type { SignStep } from "@/rules/world3d/spells/effect-steps";
import { listSignStrokes, type SignForm } from "@/rules/world3d/spells/sign-forms";
import { GroundLayer, type GroundPlace, type GroundTools } from "./ground-layer";

const CAPACITY = 12;
const SIDE = 384;
/// Знак займає трохи менше за всю картинку: краям голок і пилу треба місце.
const MARGIN = 1.08;
/// На якій відстані від штриха картинка ще пам'ятає, скільки до нього, у частках радіуса.
const SPREAD = 0.1;
/// Порядок збігається з номерами у FRAGMENT.
const MATTERS: readonly SignStep["matter"][] = ["chalk", "burnt", "carved", "frost", "wax", "inlaid"];
type Sign = Omit<GroundPlace, "reach"> & Pick<SignStep, "form" | "matter" | "glow"> & { yaw: number; lights: number; colors: Record<"core" | "body" | "edge" | "dark", Color> };

export class EffectSigns extends GroundLayer {
  private readonly drawings = new Map<SignForm, DataTexture>();

  constructor(tools: GroundTools) {
    super(CAPACITY, tools, FRAGMENT, createSignUniforms);
  }

  inscribe({ form, matter, glow, yaw, lights, colors, ...place }: Sign) {
    const uniforms = this.lay({ ...place, reach: place.meters * MARGIN });
    uniforms.uDrawing.value = this.findDrawing(form);
    uniforms.uMatter.value = MATTERS.indexOf(matter);
    uniforms.uSign.value.setRGB(Math.cos(yaw), Math.sin(yaw), lights);
    uniforms.uGlow.value = glow;
    ([["uCore", "core"], ["uBody", "body"], ["uEdge", "edge"], ["uDark", "dark"]] as const).forEach(([name, tint]) => uniforms[name].value.copy(colors[tint]));
  }

  override dispose() {
    super.dispose();
    this.drawings.forEach((drawing) => drawing.dispose());
  }

  private findDrawing(form: SignForm): DataTexture {
    const known = this.drawings.get(form) ?? paintSign(form);
    this.drawings.set(form, known);
    return known;
  }
}

const createSignUniforms = (): Record<string, IUniform> => ({ uDrawing: { value: null }, uMatter: { value: 0 }, uSign: { value: new Color() }, uGlow: { value: 0 }, uCore: { value: new Color() }, uBody: { value: new Color() }, uEdge: { value: new Color() }, uDark: { value: new Color() } });

/// r — відстань до краю штриха (0.5 — сам край), g — коли цей штрих проведено. Рахується раз на вид знака.
function paintSign(form: SignForm): DataTexture {
  const strokes = listSignStrokes(form).flatMap(({ points, width }) => points.slice(1).map((to, index) => ({ from: points[index], to, half: width / 2, length: Math.hypot(to[0] - points[index][0], to[1] - points[index][1]) })));
  const total = strokes.reduce((sum, { length }) => sum + length, 0);
  const nearest = new Float32Array(SIDE * SIDE).fill(SPREAD);
  const data = new Uint8Array(SIDE * SIDE * 2).fill(255);
  const toCell = (value: number) => ((value / MARGIN) * 0.5 + 0.5) * SIDE;
  const toPlace = (cell: number) => (((cell + 0.5) / SIDE) * 2 - 1) * MARGIN;
  let done = 0;
  for (const { from, to, half, length } of strokes) {
    const [low, high] = [0, 1].map((axis) => [Math.max(0, Math.floor(toCell(Math.min(from[axis], to[axis]) - half - SPREAD))), Math.min(SIDE - 1, Math.ceil(toCell(Math.max(from[axis], to[axis]) + half + SPREAD)))]);
    for (let row = high[0]; row <= high[1]; row += 1) for (let column = low[0]; column <= low[1]; column += 1) {
      const [x, z] = [toPlace(column) - from[0], toPlace(row) - from[1]];
      const share = Math.min(1, Math.max(0, (x * (to[0] - from[0]) + z * (to[1] - from[1])) / (length * length)));
      const gap = Math.hypot(x - (to[0] - from[0]) * share, z - (to[1] - from[1]) * share) - half;
      const cell = row * SIDE + column;
      if (gap >= nearest[cell]) continue;
      nearest[cell] = gap;
      data[cell * 2] = Math.max(0, (gap / SPREAD) * 0.5 + 0.5) * 255;
      data[cell * 2 + 1] = ((done + length * share) / total) * 255;
    }
    done += length;
  }
  const drawing = new DataTexture(data, SIDE, SIDE, RGFormat, UnsignedByteType);
  drawing.minFilter = drawing.magFilter = LinearFilter;
  drawing.unpackAlignment = 1;
  drawing.needsUpdate = true;
  return drawing;
}

const FRAGMENT = /* glsl */ `
uniform mat4 projectionMatrix; uniform sampler2D uDrawing; uniform int uMatter; uniform vec3 uSign; uniform float uGlow; uniform vec3 uCore,uBody,uEdge,uDark;
/// Відстань до краю штриха в метрах: відʼємна всередині.
float readGap(vec2 at){ return (texture(uDrawing,at).r-.5)*${(2 * SPREAD).toFixed(2)}*uPlace.w; }
vec2 turnToSign(vec2 way){ return vec2(uSign.x*way.x-uSign.y*way.y,uSign.y*way.x+uSign.x*way.y); }
void main(){
  float size=uPlace.w; findGround(size*${MARGIN}); float worn=findBoots(p); if(worn>.9) discard;
  vec2 at=turnToSign(o.xz)/(size*${(2 * MARGIN).toFixed(2)})+.5; float pixel=away/projectionMatrix[1][1]*2.*uSceneLens.w/max(dot(normal,eye),.25);
  vec2 grain=texture(uNoise,p*1.7+uTimes.w).rg, fine=texture(uNoise,p*6.3).rg;
  /// Здалеку риска ширшає: волосину з тактичної висоти не видно.
  float gap=readGap(at)-min(pixel*.7,size*.012); if(uMatter==3) gap-=size*.03*smoothstep(.45,.8,fine.x*.6+grain.y*.5)-size*.008; else gap+=(fine.y-.5)*size*(uMatter==0?.012:.006);
  /// Різьблення кришиться по краях і зникає там, де камінь обривається сходинкою чи краєм.
  bool isCut=uMatter==2||uMatter==5; float rough=isCut?(texture(uNoise,p*11.).r-.5)*min(size*.022,.05):0.; gap+=rough;
  float order=texelFetch(uDrawing,ivec2(clamp(at,0.,1.)*${(SIDE - 0.01).toFixed(2)}),0).g; float hand=age/uTimes.z*1.03; float drawn=smoothstep(order-.001,order+.012,hand); if(drawn<=0.) discard;
  float flat3=smoothstep(.3,.6,normal.y); float leaves=smoothstep(.8,1.,life); float kept=smoothstep(leaves*1.3-.25,leaves*1.3,grain.x*.6+fine.x*.4); float shown=drawn*flat3*(1.-worn)*kept;
  float chipped=texture(uNoise,p*.9).g; if(isCut) shown*=(1.-smoothstep(.04,.15,abs(o.y)+(chipped-.5)*.12))*(uMatter==5?1.:mix(.25,1.,smoothstep(.26,.4,chipped+fine.y*.15)));
  float line=smoothstep(pixel*.8+.002,-pixel*.8-.002,gap); float fresh=exp(-max(hand-order,0.)*uTimes.z*4.)*step(hand,1.6);
  float relit=uSign.z>0.?(age-uTimes.z)/uSign.z:-1.; float torch=smoothstep(order-.02,order+.02,relit*1.04); float crest=torch*exp(-max(relit*1.04-order,0.)*7.);
  vec2 step2=vec2(1.5/${SIDE}.,0.); vec2 slope=vec2(readGap(at+step2)-readGap(at-step2),readGap(at+step2.yx)-readGap(at-step2.yx)); slope=length(slope)>1e-6?normalize(slope):vec2(0.); slope=vec2(uSign.x*slope.x+uSign.y*slope.y,-uSign.y*slope.x+uSign.x*slope.y);
  vec3 sun=normalize(mix(vec3(.45,.6,.3),uSunWay,uDaylight)); vec3 tone=vec3(0.), stone=vec3(0.); float cover=0., sunk=line;
  if(uMatter==0){ float rub=smoothstep(.36,.6,fine.x*.6+texture(uNoise,p*17.).g*.45); float dust=smoothstep(size*.035,0.,gap)*.14*grain.x; cover=max(line*mix(.18,.88,rub),dust); tone=uCore*air*.72*cover; }
  else if(uMatter==1){ float soot=smoothstep(size*.07,0.,gap)*smoothstep(.2,.7,grain.x+.15); cover=max(line*.95,soot*.55); tone=uDark*air*.35*cover; float heat=max(fresh,exp(-max(age-uTimes.z,0.)*1.1)*smoothstep(.35,.7,fine.y*.6+grain.x*.5)); tone+=liftGlow(mix(uEdge,uBody,heat)*heat*line*(.5+uGlow)*1.4); }
  else if(isCut){
    /// Борозна в камені: крізь отвір видно стінку, а дно зсунуте вглиб уздовж погляду.
    vec2 under=turnToSign(-eye.xz/max(eye.y,.45)*(uMatter==5?min(size*.03,.075):min(size*.016,.035)))/(size*${(2 * MARGIN).toFixed(2)}); float bed=line*smoothstep(pixel,-pixel,readGap(at+under)+rough);
    float lip=smoothstep(.014+pixel,0.,gap)*(1.-line); float facing=dot(slope,sun.xz);
    stone=air*vec3(.3,.27,.23);
#ifdef SHOWN
    stone=texture(uSceneColor,gl_FragCoord.xy*uSceneLens.zw).rgb;
#endif
    cover=max(line*.98,lip*.65); stone*=(line-bed)*(.2+.55*max(-facing,0.))+bed*.07+lip*(.45+1.1*max(facing,0.));
    sunk=bed*(.08+.8*smoothstep(.42,.72,grain.x))+(line-bed)*.03;
    if(uMatter==5){ float flow=smoothstep(.3,.72,texture(uNoise,p*2.3+uTimes.w*.6).g*.7+fine.x*.3); vec3 ink=mix(uDark*.7,uBody,flow)*air; float gleam=pow(max(dot(reflect(-eye,normalize(normal+vec3(slope.x,0.,slope.y)*.7)),sun),0.),18.);
      stone=mix(stone,ink+uCore*air*gleam*.7,bed); cover=max(cover,line); sunk=bed*(.25+.75*flow); } }
  else if(uMatter==3){ float bed=smoothstep(size*.05,0.,gap)*.45*smoothstep(.35,.65,fine.y); cover=max(line*(.7+.25*fine.x),bed); tone=mix(uBody,uCore,.4+.5*fine.x)*air*cover*.95; tone+=uCore*air*step(.8,fine.y)*line*.4; }
  else { float dome=smoothstep(0.,-size*.018,gap); vec3 n=normalize(vec3(slope.x,0.,slope.y)*(1.-dome)*1.2+normal); float gloss=pow(max(dot(reflect(-eye,n),sun),0.),22.); cover=line*.97; tone=(uBody*air*(.55+.5*max(dot(n,sun),0.))+air*gloss*.9)*cover; }
  vec3 glow=mix(uBody,uCore,crest)*(torch*(.15+.7*grain.y)*uGlow+crest*1.1)*min(sunk,cover*1.3); if(uMatter!=1) glow+=uCore*fresh*sunk*uGlow*.15; glow+=uBody*smoothstep(size*.05,0.,gap)*(torch*.05*uGlow+crest*.12)*(isCut?.3:1.);
  tone=liftShade(tone+liftGlow(glow))+stone; cover*=shown; if(cover<.004&&shown<.01) discard; gl_FragColor=vec4(tone*shown,cover); }`;
