import { AdditiveBlending, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import type { WorldWeather } from "@/rules/world3d/nodes";
import { createDice } from "./mesh-writer";
import { COMMON_PARS, type SharedUniforms } from "./world-material";

const KINDS = {
  rain: { speed: 13, drift: 1.6, width: 0.012, length: 0.45, tone: [0.75, 0.86, 1], alpha: 0.26, share: 0.65 },
  snow: { speed: 1.3, drift: 1, width: 0.045, length: 0.045, tone: [0.95, 0.98, 1], alpha: 0.85, share: 0.7 },
  ash: { speed: 0.5, drift: 1.4, width: 0.035, length: 0.035, tone: [0.34, 0.3, 0.28], alpha: 0.7, share: 0.45 },
} as const;
const BOX = new Vector3(44, 26, 44);

/// Краплі живуть у коробці навколо камери; де немає неба над головою, там і дощу немає.
export class Precipitation {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private count = 0;

  constructor(shared: SharedUniforms, private readonly limit: number) {
    const plane = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.getAttribute("position"));
    const dice = createDice(77);
    geometry.setAttribute("seed", new InstancedBufferAttribute(Float32Array.from({ length: limit * 4 }, () => dice.roll()), 4));
    this.material = new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...shared, uBox: { value: BOX }, uCenter: { value: new Vector3() }, uSpeed: { value: 1 }, uDrift: { value: 1 }, uShape: { value: new Vector3() }, uTone: { value: new Color() }, uRound: { value: 0 } },
      vertexShader: /* glsl */ `${COMMON_PARS} attribute vec4 seed; uniform vec3 uBox,uCenter,uShape; uniform vec2 uWind; uniform float uSpeed,uDrift,uRound; varying vec2 vAt; varying float vFade; varying vec3 vLit;
        void main(){ vec3 fall=vec3(uWind.x*uDrift,-uSpeed*(.8+seed.w*.4),uWind.y*uDrift); vec3 at=seed.xyz*uBox+fall*uTime; if(uRound>.5) at.xz+=vec2(sin(uTime*(.6+seed.w)+seed.x*40.),cos(uTime*(.5+seed.z)+seed.y*40.))*.5;
          at=mod(at-uCenter+uBox*.5,uBox)-uBox*.5+uCenter; vec4 bounced=readLight(at); vec3 way=normalize(fall); vec3 eye=normalize(cameraPosition-at); vec3 side=normalize(cross(eye,way));
          float far=distance(cameraPosition,at); vFade=smoothstep(.72,.95,bounced.a)*smoothstep(1.2,4.,far); vAt=position.xy*2.; vLit=bounced.rgb;
          float width=max(uShape.x,far*.00085); vec3 p=uRound>.5?at+(vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*position.x+vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*position.y)*width:at+side*position.x*width-way*position.y*uShape.y*(.6+seed.w*.8);
          vFade*=uShape.x/width; gl_Position=vFade<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: /* glsl */ `${COMMON_PARS} uniform vec3 uShape,uTone; uniform float uRound; varying vec2 vAt; varying float vFade; varying vec3 vLit;
        void main(){ float body=uRound>.5?smoothstep(1.,.2,length(vAt)):(1.-vAt.x*vAt.x)*smoothstep(1.,.3,abs(vAt.y)); gl_FragColor=vec4(uTone*(uFogNear*1.5+uFogSun*.25+vLit*1.4),body*vFade*uShape.z); }`,
    });
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 40;
  }

  choose(weather: WorldWeather, isUnderground: boolean) {
    this.mesh.visible = !isUnderground && weather in KINDS;
    if (!this.mesh.visible) return;
    const kind = KINDS[weather as keyof typeof KINDS];
    const { uniforms } = this.material;
    uniforms.uSpeed.value = kind.speed;
    uniforms.uDrift.value = kind.drift;
    uniforms.uShape.value.set(kind.width, kind.length, kind.alpha);
    uniforms.uTone.value.setRGB(...kind.tone);
    uniforms.uRound.value = weather === "rain" ? 0 : 1;
    this.material.blending = weather === "rain" ? AdditiveBlending : NormalBlending;
    this.count = this.limit * kind.share;
  }

  thin(share: number) {
    (this.mesh.geometry as InstancedBufferGeometry).instanceCount = Math.floor(this.count * share);
  }

  follow(center: Vector3) {
    this.material.uniforms.uCenter.value.copy(center);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}
