import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, type Color, type IUniform } from "three";
import type { EffectClock } from "./effect-clock";
import { GHOST_FORMS, shapeGhosts, type GhostForm } from "./ghost-shapes";
import { InstancedLayer, type Four } from "./instanced-layer";

const CAPACITY = 32;
/// place — опора й мить появи; path — радіус кола, швидкість, кут, висота; look — тривалість, розмір, власна фаза, нахил леза.
export type Ghost = { form: GhostForm; place: Four; path: Four; look: Four };

/// Примарні речі зі справжньою формою: кисть, марево бочки, кинджали. Спершу глибина, тож крізь річ не видно її нутрощів.
export class EffectGhosts extends InstancedLayer<"iPlace" | "iPath" | "iLook" | "iCore" | "iEdge"> {
  constructor(daylight: IUniform<number>, clock: EffectClock, isCalm: boolean, capacity = CAPACITY) {
    const look = { shape: shapeGhosts(), side: 2 as const, uniforms: { uDaylight: daylight, uNow: clock.now, uFlow: { value: isCalm ? 0 : 1 } }, vertexShader: VERTEX };
    super(capacity, ["iPlace", "iPath", "iLook", "iCore", "iEdge"], [
      { ...look, order: 27, depthWrite: true, colorWrite: false, fragmentShader: `${READ} void main(){ if(vShown<.05) discard; gl_FragColor=vec4(0.); }` },
      { ...look, order: 28, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, fragmentShader: `${READ}${PAINT}` },
    ]);
  }

  raise({ form, place, path, look }: Ghost, core: Color, edge: Color): number {
    return this.add({ iPlace: place, iPath: path, iLook: look, iCore: [core.r, core.g, core.b, GHOST_FORMS.indexOf(form)], iEdge: [edge.r, edge.g, edge.b, 0] });
  }
}

const VERTEX = /* glsl */ `invariant gl_Position; uniform float uNow,uFlow; attribute vec4 iPlace,iPath,iLook,iCore,iEdge,meta; attribute vec3 color; varying vec3 vWorld,vOut,vCore,vEdge; varying float vShown,vForm,vDye,vFlow;
void main(){
  float age=uNow-iPlace.w; if(age<0.||age>=iLook.x||iLook.x<=0.||abs(meta.y-iCore.w)>.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float flow=age*uFlow+iLook.z*17.; float rise=smoothstep(0.,.22,age); vShown=rise*(1.-smoothstep(iLook.x-.6,iLook.x,age)); vForm=iCore.w; vFlow=flow; vDye=color.r*color.r*4.; vCore=iCore.rgb; vEdge=iEdge.rgb;
  vec3 p=position, up=vec3(0.,1.,0.), ahead=vec3(sin(iPath.z),0.,cos(iPath.z)), at=iPlace.xyz+vec3(0.,iPath.w,0.);
  if(iCore.w<.5){ float reach=max(p.y-.05,0.); p.z+=reach*reach*(.5+.35*sin(flow*2.6+p.x*4.)); ahead=normalize(vec3(sin(iPath.z+.35*sin(flow*1.1)),0.,cos(iPath.z+.35*sin(flow*1.1)))); up=normalize(vec3(0.,.62,0.)+ahead*.78); ahead=normalize(cross(cross(up,ahead),up)); at.y+=.06*sin(flow*2.1); }
  /// Марево тримає форму, але по ньому повзе брижа.
  else if(iCore.w<1.5){ float band=(p.y-fract(flow*.23)*1.7+.3)*6.; p.x+=sin(p.y*15.-flow*5.)*.008*uFlow+sin(p.y*60.)*.05*exp(-band*band)*uFlow; }
  else { float turn=iPath.z+iPath.y*flow; at+=vec3(cos(turn),0.,sin(turn))*iPath.x+vec3(0.,.09*sin(flow*1.9),0.); vec3 way=vec3(-sin(turn),0.,cos(turn))*sign(iPath.y); up=normalize(way+vec3(0.,iLook.w,0.)-vec3(cos(turn),0.,sin(turn))*.35); vec3 flat3=normalize(cross(up,vec3(0.,1.,.01))); float roll=iLook.z*6.28+flow*1.4; ahead=flat3*cos(roll)+cross(up,flat3)*sin(roll); }
  vec3 side=normalize(cross(up,ahead)); float size=iLook.y*mix(.55,1.,rise); vWorld=at+(side*p.x+up*p.y+ahead*p.z)*size; vOut=side*normal.x+up*normal.y+ahead*normal.z; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const READ = /* glsl */ `varying vec3 vWorld,vOut,vCore,vEdge; varying float vShown,vForm,vDye,vFlow;`;

const PAINT = /* glsl */ `
uniform float uDaylight;
void main(){
  if(vShown<.01) discard; vec3 eye=normalize(cameraPosition-vWorld), n=normalize(vOut); if(dot(n,eye)<0.) n=-n; vec3 sun=normalize(vec3(.35,.8,.45));
  float facing=clamp(dot(n,eye),0.,1.); float rim=pow(1.-facing,1.8); float key=max(dot(n,sun),0.); float sky=n.y*.5+.5; float lit=.2+.22*sky+.62*key; vec3 tone; float cover;
  if(vForm<.5){ tone=mix(vEdge,vCore,.25+.6*key)*lit*.75+vCore*rim*.5; cover=.5+.35*rim; }
  else if(vForm<1.5){ tone=vCore*clamp(vDye,.18,1.2)*lit+vEdge*(rim*.55+.07*(.5+.5*sin(vWorld.y*38.-vFlow*4.))); cover=.62+.25*rim; }
  else { float shine=pow(max(dot(reflect(-eye,n),sun),0.),14.); tone=mix(vEdge,vCore,smoothstep(.15,.6,vDye))*(lit+.1)+vCore*shine*.9; cover=.97; }
  gl_FragColor=vec4(tone*(1.+1.1*uDaylight),1.)*vec4(vec3(cover),cover)*vShown; }`;
