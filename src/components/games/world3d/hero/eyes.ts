import { BufferAttribute, BufferGeometry, Color, MathUtils, Matrix3, MeshStandardMaterial, Vector2, Vector3 } from "three";
import type { SharedUniforms } from "../world-material";
import { EYE_KINDS, HERO_SIDES, type HeroSide } from "@/rules/world3d/heroes/marks";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, HERO_VERTEX_WORLD, patchHeroMaterial } from "./hero-shading";

const RINGS = 26;
const SPOKES = 36;
/// Частка радіуса ока, яку займає райдужка: 12 мм, як у людини.
const IRIS = 0.35;
const CORNEA = 0.075;

export type Eyeball = { center: Vector3; radius: number };

/// Кулі нерухомі, повертається лише райдужка з рогівкою. share — частка повної густоти сітки: здалеку опуклості не видно.
export function buildEyes(balls: readonly Eyeball[], headBone: number, share = 1): BufferGeometry {
  const [rings, spokes] = [RINGS * share, SPOKES * share];
  const perEye = (rings + 1) * (spokes + 1);
  const count = perEye * balls.length;
  const arrays = { position: new Float32Array(count * 3), eyeCenter: new Float32Array(count * 3) };
  const index: number[] = [];
  balls.forEach((ball, eye) => {
    for (let ring = 0; ring <= rings; ring += 1) for (let spoke = 0; spoke <= spokes; spoke += 1) {
      const at = eye * perEye + ring * (spokes + 1) + spoke;
      const spot = findEyeWay(ring / rings, spoke / spokes).multiplyScalar(ball.radius).add(ball.center);
      spot.toArray(arrays.position, at * 3);
      ball.center.toArray(arrays.eyeCenter, at * 3);
      if (ring < rings && spoke < spokes) index.push(at, at + spokes + 1, at + 1, at + 1, at + spokes + 1, at + spokes + 2);
    }
  });
  const geometry = new BufferGeometry();
  for (const [name, values] of Object.entries(arrays)) geometry.setAttribute(name, new BufferAttribute(values, 3));
  geometry.setAttribute("eyeSide", new BufferAttribute(Uint8Array.from({ length: count }, (_, at) => Math.floor(at / perEye)), 1));
  geometry.setAttribute("skinIndex", new BufferAttribute(Uint8Array.from({ length: count * 4 }, (_, at) => (at % 4 ? 0 : headBone)), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(Float32Array.from({ length: count * 4 }, (_, at) => (at % 4 ? 0 : 1)), 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/// Полюс дивиться вперед: там найгустіша сітка, бо там райдужка.
function findEyeWay(ring: number, spoke: number): Vector3 {
  const turn = Math.PI * 0.62 * ring ** 1.25;
  const around = spoke * Math.PI * 2;
  return new Vector3(Math.sin(turn) * Math.cos(around), Math.sin(turn) * Math.sin(around), Math.cos(turn));
}

/// Опуклість рогівки в частках радіуса; way — напрям від центра ока в просторі погляду.
export const CORNEA_GLSL = /* glsl */ `float findCornea(vec3 way){ float share=way.z>0.?max(0.,1.-length(way.xy)/${(IRIS * 1.08).toFixed(4)}):0.; return ${CORNEA}*share*share*(3.-2.*share); }`;

const OPENING = { spots: 16, reach: 1.2, least: 0.1 };

/// Краї розтину кожного ока зліва направо від носа до скроні: x — верхня повіка, y — нижня, у радіусах ока. Рахуємо за ребрами, а не вершинами, тож рідка сітка дає ту саму лінію.
export function traceOpenings(balls: readonly Eyeball[], positions: ArrayLike<number>, index: ArrayLike<number>): Vector2[] {
  return balls.flatMap((ball) => {
    const outward = Math.sign(ball.center.x) || 1;
    const read = (corner: number) => new Vector3().fromArray(positions as number[], corner * 3).sub(ball.center).divideScalar(ball.radius).multiply(new Vector3(outward, 1, 1));
    const heights = Array.from({ length: OPENING.spots }, (): number[] => []);
    const columnOf = (x: number) => ((x / OPENING.reach + 1) / 2) * (OPENING.spots - 1);
    for (let at = 0; at < index.length; at += 1) {
      const [from, to] = [read(index[at]), read(index[at % 3 === 2 ? at - 2 : at + 1])];
      if (Math.max(from.length(), to.length()) > 1.35 || Math.min(from.z, to.z) < 0) continue;
      const [start, end] = [columnOf(from.x), columnOf(to.x)];
      for (let column = Math.max(0, Math.ceil(Math.min(start, end))); column <= Math.min(OPENING.spots - 1, Math.max(start, end)); column += 1)
        if (start !== end) heights[column].push(from.y + ((to.y - from.y) * (column - start)) / (end - start));
    }
    const edges = heights.map((column) => column.sort((low, high) => low - high).slice(1).map((high, at) => new Vector2(high, column[at])).reduce((widest, gap) => (gap.x - gap.y > widest.x - widest.y ? gap : widest), new Vector2()));
    const open = findOpenRun(edges);
    return edges.map((edge, at) => {
      if (!open.length || open.includes(at)) return edge;
      const corner = edges[open.reduce((near, other) => (Math.abs(other - at) < Math.abs(near - at) ? other : near))];
      return new Vector2().setScalar((corner.x + corner.y) / 2);
    });
  });
}

/// Стовпчики самого розтину: від середини ока в обидва боки, доки просвіт тягнеться без розриву; просвіти між рідкими гранями скроні сюди не входять.
function findOpenRun(edges: readonly Vector2[]): number[] {
  const middle = OPENING.spots >> 1;
  const walk = (step: number) => {
    const run: number[] = [];
    for (let at = middle; edges[at] && edges[at].x - edges[at].y > OPENING.least; at += step) {
      if (run.length && (edges[at].x < edges[at - step].y || edges[at].y > edges[at - step].x)) break;
      run.push(at);
    }
    return run;
  };
  return [...walk(-1), ...walk(1).slice(1)];
}

/// Нижні вії рідші й тонші за верхні, а біля носа їх немає.
const LOWER_LASHES = { keeps: 2, width: { man: 0.35, woman: 0.22 }, inner: -0.3 };

/// Вії зліплено на одній голові, а повіки в кожної свої: вія повертається довкола ока так, щоб корінь став на край повіки. spots — по чотири числа на точку, seeds — по два на вію, перше задає товщину. Повертає, скільки вій лишилося: вони зсунуті на початок.
export function seatLashes(spots: Float32Array, seeds: Uint8Array, points: number, balls: readonly { center: readonly number[]; radius: number }[], openings: readonly Vector2[], feminine = 0): number {
  const lowerWidth = MathUtils.lerp(LOWER_LASHES.width.man, LOWER_LASHES.width.woman, feminine);
  let [kept, lower] = [0, 0];
  for (let strand = 0; strand < spots.length / points / 4; strand += 1) {
    const root = strand * points * 4;
    const eye = balls.findIndex(({ center }) => center[0] * spots[root] > 0);
    if (eye < 0) continue;
    const { center, radius } = balls[eye];
    const [x, y, z] = [0, 1, 2].map((axis) => (spots[root + axis] - center[axis]) / radius);
    const column = Math.max(0, Math.min(1, ((x * Math.sign(center[0])) / OPENING.reach + 1) / 2)) * (OPENING.spots - 1), first = Math.min(Math.floor(column), OPENING.spots - 2);
    const edge = openings[eye * OPENING.spots + first].clone().lerp(openings[eye * OPENING.spots + first + 1], column - first);
    const isLower = Math.abs(edge.y - y) < Math.abs(edge.x - y);
    if (isLower && (x * Math.sign(center[0]) < LOWER_LASHES.inner || (lower += 1) % LOWER_LASHES.keeps)) continue;
    const reach = Math.hypot(y, z), height = isLower ? edge.y : edge.x;
    const turn = Math.asin(Math.max(-1, Math.min(1, height / reach))) - Math.atan2(y, z);
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    for (let at = root; at < root + points * 4; at += 4) {
      const [up, out] = [spots[at + 1] - center[1], spots[at + 2] - center[2]];
      spots[at + 1] = center[1] + up * cos + out * sin;
      spots[at + 2] = center[2] + out * cos - up * sin;
    }
    spots.copyWithin(kept * points * 4, root, root + points * 4);
    seeds.set([seeds[strand * 2] * (isLower ? lowerWidth : 1), seeds[strand * 2 + 1]], kept * 2);
    kept += 1;
  }
  return kept;
}

/// at — точка відносно центра ока в радіусах, x до скроні. Повертає, на скільки вона вище верхнього краю, нижче нижнього, і чи розтин тут іще відкритий.
export const LID_EDGES_GLSL = /* glsl */ `uniform vec2 uOpenings[${OPENING.spots * 2}];
vec3 findLidEdges(vec2 at,float eye){ float column=clamp((at.x/${OPENING.reach.toFixed(2)}+1.)*.5,0.,1.)*${OPENING.spots - 1}., first=min(floor(column),${OPENING.spots - 2}.); int spot=int(eye+.5)*${OPENING.spots}+int(first); vec2 here=uOpenings[spot], next=uOpenings[spot+1], edge=mix(here,next,column-first), lean=mix(next-uOpenings[max(spot-1,0)],uOpenings[min(spot+2,${OPENING.spots * 2 - 1})]-here,column-first)*${((OPENING.spots - 1) / (4 * OPENING.reach)).toFixed(3)};
  return vec3(vec2(at.y-edge.x,edge.y-at.y)/sqrt(1.+lean*lean),smoothstep(.04,.25,edge.x-edge.y)); }`;

/// У спокої нижня повіка торкається райдужки, а верхня накриває її верх: у чоловіка помітно, у жінки ледь. Більше — сон, менше — переляк. Розтин майже завжди нижчий за центр ока, тож спершу опускається погляд, а повіка рухається на решту.
const RESTING_COVER = { man: 0.18, woman: 0.1 };
const LID_REACH = { least: -0.32, most: 0.3 };
const DROP_REACH = 0.12;
/// Притомний погляд нових героїв; збережені лишаються при своїх повіках.
const AWAKE = { cover: { man: 0.07, woman: 0.05 }, least: -0.45, drop: 0.4 };
/// На стільки повіки вже опущені у формі woman (calm_lids.py): погляд спокійний ще до міміки й на далеких рівнях.
const CALM_LIDS = 0.16;

/// lid — скільки кліпання додати, щоб повіки цієї голови стояли як у спокої; відʼємне — розкрити. drop — на скільки радіан опустити погляд.
export function findRestingEyes(openings: readonly Vector2[], feminine = 0, isAwake = false): { lid: number; drop: number } {
  const { cover, least, drop: dropShare } = isAwake ? AWAKE : { cover: RESTING_COVER, least: LID_REACH.least, drop: 1 };
  const middles = openings.filter((_, at) => Math.abs((at % OPENING.spots) - (OPENING.spots - 1) / 2) < 1 && openings[at].x - openings[at].y > OPENING.least);
  if (!middles.length) return { lid: 0, drop: 0 };
  const upper = middles.reduce((sum, { x }) => sum + x, 0) / middles.length, lower = middles.reduce((sum, { y }) => sum + y, 0) / middles.length;
  const drop = Math.min(DROP_REACH, Math.max(0, -lower - IRIS)) * dropShare;
  return { lid: Math.max(least, Math.min(LID_REACH.most, (upper - (IRIS - MathUtils.lerp(cover.man, cover.woman, feminine) - drop)) / (upper - lower))), drop };
}

/// Повіки замикаються вздовж прямої, тож пів шляху показує весь: скільки моргання треба саме цій голові, щоб не лишилося просвіту. Вираз зліплено на одній голові, а носять його й інші.
export function findClosingShare(open: readonly Vector2[], half: readonly Vector2[], feminine = 0): number {
  const wanted = open.map((edge, at) => [edge.x - edge.y, half[at].x - half[at].y]).filter(([before, after]) => before > 0.25 && after > OPENING.least).map(([before, after]) => (0.5 * before) / Math.max(before - after, 0.01));
  return Math.min(1.35, Math.max(1 - CALM_LIDS * feminine, ...wanted));
}

/// Обидва ока однакові: такого боку нема.
const NO_SIDE = -9;

export type EyeColors = { iris: string; ring: string; sclera: string; glow: number; slit: number; irisSize: number; pupil: number; feminine: number; other?: { side: HeroSide; iris: string; kind: (typeof EYE_KINDS)[number] }; isAwake?: boolean };

/// Під повікою, що змикається, рогівка сідає, а око відступає: рідка сітка повіки не обтягла б їх, і зіниця світилась би крізь шкіру.
const VERTEX_PARS = /* glsl */ `${HERO_VERTEX_PARS} attribute vec3 eyeCenter; attribute float eyeSide; uniform mat3 uGaze[2]; uniform float uBlink; varying vec3 vEyeAt; varying vec3 vEyeView; varying vec3 vEyeAxis; varying vec3 vEyeRest; ${CORNEA_GLSL}`;
const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS} varying vec3 vEyeAt; varying vec3 vEyeView; varying vec3 vEyeAxis; varying vec3 vEyeRest; uniform vec3 uIris,uRing,uSclera,uOtherIris; uniform vec2 uOtherEye; uniform float uGlow,uSlit,uIrisSize,uPupil,uBlink,uFeminine;
${LID_EDGES_GLSL}
float pick(float man,float woman){ return mix(man,woman,uFeminine); }
float hash21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float grain(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
float ringGrain(float turn,float cells,float far){ float at=(turn/6.2831853+.5)*cells; float a=floor(at),f=fract(at); f=f*f*(3.-2.*f); return mix(grain(vec2(mod(a,cells)*7.3,far)),grain(vec2(mod(a+1.,cells)*7.3,far)),f); }`;
/// Райдужка лежить під рогівкою: зсув за напрямом погляду дає глибину без окремої геометрії. Верхня повіка несе свою тінь із собою, коли опускається.
const READ_EYE = /* glsl */ `${HERO_READ_LIGHT}
  vec3 at=normalize(vEyeAt), seen=normalize(vEyeView); float aslant=length(at.xy); vec3 lids=findLidEdges(vEyeRest.xy,vEyeRest.z); float inner=-vEyeRest.x, above=max(-lids.x+max(uBlink,uBlink*.5)*(lids.x+lids.y),0.), below=max(-lids.y,0.);
  float corner=smoothstep(.6,.74,inner), tear=(1.-smoothstep(.02,.07,below)); float cavity=mix(pick(.22,.2),1.,smoothstep(pick(.0,-.02),pick(.17,.27),above))*mix(.68,1.,smoothstep(.0,pick(.12,.14),below))*mix(1.,pick(.82,.72),smoothstep(pick(.36,.32),.85,abs(inner))); cavity=max(cavity,max(mix(pick(.3,.24),pick(.6,.52),smoothstep(.35,.7,abs(inner))),corner*.85))*(1.-.22*uFeminine*(1.-smoothstep(.03,.33,above)));
  vec3 bent=refract(-seen,vec3(0.,0.,1.),1./1.33); vec2 iris=(at.xy+bent.xy/max(-bent.z,.35)*.2*smoothstep(${IRIS.toFixed(3)}*uIrisSize,.2,aslant))/(${IRIS.toFixed(3)}*uIrisSize);
  float far=length(iris), turn=atan(iris.y,iris.x); float isIris=at.z>0.?1.-smoothstep(.9,1.07,far):0.;
  vec3 ownIris=uIris; float clouded=0., crafted=0., carved=0.;
  if(abs(vEyeRest.z-uOtherEye.x)<.5){ ownIris=uOtherIris; clouded=step(.5,uOtherEye.y)*step(uOtherEye.y,1.5); crafted=step(1.5,uOtherEye.y); }
  float fibres=ringGrain(turn,58.,far*2.6+2.)*.6+ringGrain(turn,140.,far*5.)*.4, blotch=grain(iris*2.3+4.); float collar=exp(-pow((far-.5-(fibres-.5)*.2-(blotch-.5)*.16)/.13,2.));
  vec3 tone=mix(vec3(dot(ownIris,vec3(.3,.6,.1))),ownIris,.72)*.72; vec3 color=mix(tone*.5,tone*1.35,fibres*.8+blotch*.25)*mix(1.55,1.,smoothstep(uPupil,.78,far)); color=mix(color,color*vec3(1.6,1.15,.65),collar*.45); color=mix(color,mix(uRing,tone*.16,.6),smoothstep(.72,.95,far+(fibres-.5)*.14)*.94);
  vec2 hole=iris*mix(vec2(1.),uSlit<0.?vec2(.6,1.9):vec2(3.4,.55),abs(uSlit)); float pupil=1.-smoothstep(uPupil-.05,uPupil+.05,length(hole)+(fibres-.5)*.03); color*=1.-pupil*.985; color*=mix(1.3,.7,smoothstep(-.8,.75,iris.y));
  /// Більмо: мутна рогівка ховає зіницю нерівно, а край райдужки ще вгадується.
  if(clouded+crafted>0.){ float film=clouded*(.80+.16*blotch)*smoothstep(1.25,.55,far); color=mix(color,mix(vec3(.40,.43,.44),tone+.16,.34)*(.82+.3*blotch),film);
  /// Штучне око: темна куля з карбованими колами й живим кільцем на місці райдужки.
  carved=smoothstep(.10,.03,abs(fract(aslant*7.)-.5))*.6+smoothstep(.06,.02,abs(fract(turn*1.2732)-.5))*step(1.05,far)*.5; float ember=exp(-pow((far-.62)/.20,2.))+.9*smoothstep(.24,.12,far);
  color=mix(color,ownIris*(.25+1.1*ember)*(1.-.5*carved),crafted); }
  float vein=pow(1.-abs(grain(vec2(at.y*26.+grain(at.xy*11.)*3.,at.x*7.))*2.-1.),9.)*smoothstep(.5,.95,aslant); vec3 white=uSclera*pick(.62,.5)*mix(vec3(1.),mix(vec3(.86,.56,.48),vec3(.84,.7,.6),uFeminine),clamp(vein*.5+smoothstep(.3,.8,abs(inner))*.6+(1.-smoothstep(.0,.3,min(above,below)))*.35,0.,1.));
  if(crafted>0.) white=mix(white,vec3(.11,.095,.08)*(1.-.75*carved)*(.8+.4*blotch),crafted);
  white=mix(white,mix(vec3(.58,.25,.21),uSclera*vec3(.56,.4,.34),uFeminine),max(corner,tear*.55)); diffuseColor.rgb=mix(mix(white,color,isIris),vec3(.05,.026,.02),max(smoothstep(.75,1.,uBlink),(1.-smoothstep(pick(.02,.0),pick(.085,.12+.15*smoothstep(-.3,.6,-inner)*(.5+grain(vec2(inner*11.,3.)))),above))*lids.z*mix(.6,.95,smoothstep(-.6,.2,-inner))*smoothstep(.95,.7,-inner))); float wetness=0.;
  vec2 glintAt=mix(vec2(.24,.4),vec2(.34,.36),uFeminine)+seen.xy*.6; glintAt*=min(1.,pick(.55,.5)/length(glintAt)); vec2 toGlint=at.xy/${IRIS.toFixed(3)}-vec2(glintAt.x,max(glintAt.y,.18)); float glintSoft=pick(.05,.06)+fwidth(toGlint.y)*.7, glint=at.z>0.?1.-smoothstep(-glintSoft,glintSoft,length(toGlint*vec2(pick(1.,1.25),1.))-pick(.15,.1)):0.;`;
/// Головний відблиск намальовано, а не пораховано від ламп: він є в кожному світлі, однаково в обох очах, і лише яскравішає разом зі світлом довкола.
const PUT_GLINT = /* glsl */ `float glintLight=dot(heroAround,vec3(.33))*pick(7.,4.)+dot(heroLack,vec3(.33))*pick(9.,3.5)+dot(reflectedLight.directDiffuse,vec3(.33))/heroGrey*pick(1.6,1.1); reflectedLight.directSpecular=reflectedLight.directSpecular*.3+vec3(1.,.98,.94)*glint*glintLight*smoothstep(.02,.12,above)*(1.-smoothstep(.35,.7,uBlink));`;
/// Сітка — гладка куля, а нахил рогівки рахується для кожного пікселя: відблиск не ламається на гранях.
const BEND_CORNEA = /* glsl */ `#include <normal_fragment_maps>
  { float rise=at.z>0.?max(0.,1.-aslant/${(IRIS * 1.08).toFixed(4)}):0.; vec3 aside=normal*dot(normal,vEyeAxis)-vEyeAxis; normal=normalize(normal+aside/max(length(aside),1e-4)*${((CORNEA * 6) / (IRIS * 1.08)).toFixed(4)}*rise*(1.-rise)*at.z); }`;
/// Лампи й сонце тут — плями з розміром, а небо відбивається різко.
const LIGHT_EYE = /* glsl */ `material.roughness=.24;
#include <lights_fragment_begin>
  material.roughness=.06;`;

export function createEyeMaterial(shared: SharedUniforms, colors: EyeColors) {
  const linear = (hex: string) => ({ value: new Color(hex) });
  const gazes = [new Matrix3(), new Matrix3()];
  const blink = { value: 0 };
  const openings = Array.from({ length: OPENING.spots * 2 }, () => new Vector2());
  const uniforms = { uIris: linear(colors.iris), uRing: linear(colors.ring), uSclera: linear(colors.sclera), uGlow: { value: colors.glow }, uSlit: { value: colors.slit }, uIrisSize: { value: colors.irisSize }, uPupil: { value: colors.pupil }, uFeminine: { value: colors.feminine }, uGaze: { value: gazes }, uBlink: blink, uOpenings: { value: openings }, uOtherIris: linear(colors.other?.iris ?? colors.iris), uOtherEye: { value: colors.other ? new Vector2(HERO_SIDES.indexOf(colors.other.side), EYE_KINDS.indexOf(colors.other.kind)) : new Vector2(NO_SIDE, 0) } };
  const material = patchHeroMaterial(new MeshStandardMaterial({ roughness: 0.06 }), "eye", shared, uniforms, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", "mat3 gaze=uGaze[int(eyeSide+.5)]; vec3 way=normalize(position-eyeCenter); vEyeAt=way*gaze; vec3 transformed=position+(position-eyeCenter)*(findCornea(vEyeAt)*(1.-smoothstep(.2,.7,uBlink))-.1*smoothstep(.6,1.,uBlink)); vEyeRest=vec3(way.x*sign(eyeCenter.x),way.y,eyeSide);")
      .replace("#include <project_vertex>", `#include <project_vertex>\n${HERO_VERTEX_WORLD}
#ifdef USE_SKINNING
  mat3 turned=mat3(modelMatrix)*mat3(bindMatrixInverse*skinMatrix*bindMatrix)*gaze;
#else
  mat3 turned=mat3(modelMatrix)*gaze;
#endif
  vEyeView=transpose(turned)*(cameraPosition-vWorld); vEyeAxis=normalize(mat3(viewMatrix)*turned*vec3(0.,0.,1.));`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <map_fragment>", READ_EYE)
      .replace("#include <normal_fragment_maps>", BEND_CORNEA)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=color*isIris*max(uGlow*(1.-clouded),crafted*.55)*mix(1.4,.45,smoothstep(-.6,.6,iris.y))+vec3(glint*uGlow*smoothstep(.02,.12,above)*(1.-smoothstep(.35,.7,uBlink)));")
      .replace("#include <lights_fragment_begin>", LIGHT_EYE)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n vec3 mirrored=reflectedLight.indirectSpecular;\n${HERO_PUT_LIGHT} reflectedLight.directDiffuse*=mix(vec3(cavity),vec3(1.),vec3(.12,.02,.0)); reflectedLight.indirectSpecular=mirrored*.55*mix(uDeep,1.,open*open)*ambientReach;
  float lidded=smoothstep(.04,.3,above); reflectedLight.directSpecular*=max(lidded*smoothstep(.0,.12,below),max(tear,corner)*.35); reflectedLight.indirectSpecular*=mix(.2,1.,lidded); ${PUT_GLINT}`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
  return { material, gazes, blink, openings };
}
