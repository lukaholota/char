import { Group, Matrix4, Sphere } from "three";
import { buildStrands, paintStrandSpots } from "../hero/strand-hair";
import type { SharedUniforms } from "../world-material";

/// По волосині кожного роду: коли перший герой голений, шейдери зачіски й брів однаково збираються заздалегідь.
export function buildStrandSamples(shared: SharedUniforms) {
  const spots = paintStrandSpots(new Float32Array(8));
  const strands = { spots, seeds: new Uint8Array(2), count: 1, points: 2, whole: 1 };
  const place = { head: new Matrix4(), chest: new Matrix4() };
  const look = { root: "#000", tip: "#000", width: 0.001, taper: 1, gloss: 0, spread: 0, thins: 1, solid: 1 };
  const samples = [0, 0.01].map((loose) => buildStrands(shared, strands, { ...look, loose }, place, new Sphere()));
  const root = new Group().add(...samples.map(({ mesh }) => Object.assign(mesh, { castShadow: true })));
  const dispose = () => {
    samples.forEach((sample) => sample.dispose());
    spots.dispose();
    root.removeFromParent();
  };
  return { root, dispose };
}
