import { Vector4, type Vector3 } from "three";

/// Стільки найближчих постатей шейдер відрізняє від каменю.
const BODIES = 8;

export const createBodiesUniform = () => ({ value: Array.from({ length: BODIES }, () => new Vector4()) });

export function writeBodies(bodies: readonly Vector4[], center: Vector3, figures: readonly { spot: Vector3; figure: { height: number } }[]) {
  const near = [...figures].sort((left, right) => left.spot.distanceToSquared(center) - right.spot.distanceToSquared(center));
  bodies.forEach((body, index) => {
    const actor = near[index];
    if (actor) body.set(actor.spot.x, actor.spot.y, actor.spot.z, actor.figure.height);
    else body.setW(0);
  });
}

export const READ_BODIES = /* glsl */ `
uniform vec4 uBodies[${BODIES}];
float findBody(vec3 p){ float worn=0.; for(int i=0;i<${BODIES};i++){ vec4 body=uBodies[i]; vec3 o=p-body.xyz; if(body.w>0.) worn=max(worn,smoothstep(.34,.22,length(o.xz)/body.w)*smoothstep(.02,.1,o.y)*step(o.y,body.w*1.1)); } return worn; }`;
