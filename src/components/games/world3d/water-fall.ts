import { BufferAttribute, BufferGeometry } from "three";
import type { WaterNode } from "@/rules/world3d/nodes";

const ROWS = 26;
/// Скеля під порогом випирає, тож струмінь летить далі за неї.
export const FALL_REACH = 2;

export const FALL_VERTEX = /* glsl */ `attribute vec4 sheet; attribute float side; varying vec4 vSheet; varying float vSide; varying vec3 vWorld;
void main(){ vSheet=sheet; vSide=side; vec4 at=modelMatrix*vec4(position,1.); vWorld=at.xyz; gl_Position=projectionMatrix*viewMatrix*at; }`;

/// Вода прискорюється: угорі гладке скло, нижче біліє й розтягується в пасма, збоку рветься.
export const FALL_LOOK = /* glsl */ `
varying vec4 vSheet; varying float vSide; varying vec3 vWorld;
void main(){ float x=vSheet.x, down=vSheet.z, sheet=vSheet.w; float run=.62*sqrt(vSheet.y+.1)-uTime*uPace;
  float wander=(texture2D(uWater,vec2(x*.05+sheet*.4,run*.11)).z-.5)*1.1*down; vec2 thick=vec2((x+wander)*.17+sheet*.43,run*.16), thin=vec2((x+wander*.6)*.52+sheet*.19,run*.37);
  float broad=texture2D(uWater,thick).z, strand=texture2D(uWater,thin).z, thread=texture2D(uWater,vec2(x*1.45+wander,run*.5+.3)).z; float lace=texture2D(uWater,vec2(x*.42+wander*.4,run*.92+sheet*.3)).w;
  float body=broad*.45+strand*.35+thread*.2, torn=smoothstep(.02,.5,down);
  float ragged=vSide+(broad-.5)*.3*(.35+down)+(strand-.5)*.22; float hold=smoothstep(1.02,.86,ragged)*smoothstep(-.01,.03,down-(strand-.5)*.03)*smoothstep(1.01,.93,down+(strand-.5)*.1);
  float back=smoothstep(mix(-.4,.2,torn),mix(-.1,.4,torn),body)*.98, front=smoothstep(.5,.68,body+(lace-.4)*.25)*torn*.85;
  vec4 bounced=readLight(vWorld+vec3(0.,0.,.6)); vec3 ambient=uFogNear*mix(.12,1.,bounced.a)+bounced.rgb*.5+uFogSun*.12*bounced.a; ambient=mix(ambient,vec3(dot(ambient,vec3(.33))),.45);
  float white=clamp(torn*(.55+(body-.45)*1.7+lace*.35)+sheet*.2,0.,1.); float relief=clamp(.72+(strand-.45)*1.1+(thread-.5)*.7,.45,1.2);
  vec3 color=mix(mix(vec3(.03,.075,.075),vec3(.2,.34,.34),thread),mix(vec3(.4,.52,.56),vec3(.9,.95,.96),white),max(white,torn*.55))*ambient*relief;
  gl_FragColor=vec4(applyFog(color,vWorld,cameraPosition,bounced.a),clamp(mix(back,front,sheet)*hold,0.,1.)); }`;

/// Дві завіси: суцільна вода позаду й рвані пасма попереду.
export function buildFallSheets(node: WaterNode): BufferGeometry {
  const [width, height] = [node.size[0] / 1000, node.size[1] / 1000];
  const columns = Math.max(8, Math.ceil(width / 0.3));
  const [positions, sheets, sides, index]: number[][] = [[], [], [], []];
  for (const sheet of [0, 1])
    for (let row = 0; row <= ROWS; row += 1)
      for (let column = 0; column <= columns; column += 1) {
        const [across, along] = [(column / columns - 0.5) * width, row / ROWS];
        const lip = Math.min(1, along / 0.12);
        const uneven = Math.sin(across * 2.3 + sheet) * 0.16 + Math.sin(across * 5.9 + sheet * 4) * 0.07;
        const [x, y] = [across * (1 + along * 0.05), height * (1 - Math.max(0, along - 0.06) ** 1.35 * 1.09) + 0.05 + (1 - lip) * 0.05 + sheet * 0.03];
        positions.push(x, y, -1.9 + lip * 1.9 + Math.sqrt(along) * (FALL_REACH + sheet * 0.35) + uneven * lip);
        sheets.push(across, along * height, along, sheet);
        sides.push(Math.abs(across) / (width / 2));
        if (!row || !column) continue;
        const here = positions.length / 3 - 1;
        index.push(here, here - columns - 2, here - 1, here, here - columns - 1, here - columns - 2);
      }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("sheet", new BufferAttribute(new Float32Array(sheets), 4));
  geometry.setAttribute("side", new BufferAttribute(new Float32Array(sides), 1));
  geometry.setIndex(index);
  return geometry;
}
