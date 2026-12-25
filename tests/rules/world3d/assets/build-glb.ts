type Json = Record<string, unknown>;
const TYPES = { 1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4" } as const;

export class GlbDraft {
  readonly gltf: Json & { accessors: Json[]; bufferViews: Json[]; nodes: Json[]; meshes: Json[]; materials: Json[]; textures: Json[]; images: Json[]; skins: Json[] } = {
    asset: { version: "2.0" }, buffers: [], accessors: [], bufferViews: [], nodes: [], meshes: [], materials: [], textures: [], images: [], skins: [],
  };
  private readonly chunks: Uint8Array[] = [];
  private size = 0;

  addBytes(bytes: Uint8Array): number {
    this.gltf.bufferViews.push({ buffer: 0, byteOffset: this.size, byteLength: bytes.byteLength });
    const padded = new Uint8Array(Math.ceil(bytes.byteLength / 4) * 4);
    padded.set(bytes);
    this.chunks.push(padded);
    this.size += padded.byteLength;
    return this.gltf.bufferViews.length - 1;
  }

  addNumbers(values: readonly number[], width: keyof typeof TYPES, kind: "float" | "short" | "int" = "float"): number {
    const array = kind === "float" ? new Float32Array(values) : kind === "short" ? new Uint16Array(values) : new Uint32Array(values);
    const bufferView = this.addBytes(new Uint8Array(array.buffer));
    this.gltf.accessors.push({ bufferView, componentType: { float: 5126, short: 5123, int: 5125 }[kind], count: values.length / width, type: TYPES[width] });
    return this.gltf.accessors.length - 1;
  }

  build(change: (gltf: Json) => void = () => undefined): Uint8Array {
    const gltf = structuredClone({ ...this.gltf, buffers: [{ byteLength: this.size }] });
    change(gltf);
    return packGlb(JSON.stringify(gltf), Buffer.concat(this.chunks));
  }
}

export function packGlb(json: string | Uint8Array, bin: Uint8Array = new Uint8Array(), version = 2): Uint8Array {
  const text = typeof json === "string" ? new TextEncoder().encode(json) : json;
  const padded = new Uint8Array(Math.ceil(text.byteLength / 4) * 4).fill(0x20);
  padded.set(text);
  const file = new Uint8Array(12 + 8 + padded.byteLength + (bin.byteLength ? 8 + bin.byteLength : 0));
  const view = new DataView(file.buffer);
  [0x46546c67, version, file.byteLength, padded.byteLength, 0x4e4f534a].forEach((value, at) => view.setUint32(at * 4, value, true));
  file.set(padded, 20);
  if (bin.byteLength) {
    view.setUint32(20 + padded.byteLength, bin.byteLength, true);
    view.setUint32(24 + padded.byteLength, 0x004e4942, true);
    file.set(bin, 28 + padded.byteLength);
  }
  return file;
}

/// Ящик 2 × 1 × 1 м із розгорткою; верх ширший, щоб було видно, де гора.
export function draftBox(): GlbDraft {
  const draft = new GlbDraft();
  const spots = [[-1, 0, -0.5], [1, 0, -0.5], [1, 0, 0.5], [-1, 0, 0.5], [-1, 1, -0.5], [1, 1, -0.5], [1, 1, 0.5], [-1, 1, 0.5]].flat();
  const indices = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 5, 1], [0, 4, 5], [3, 2, 6], [3, 6, 7], [0, 3, 7], [0, 7, 4], [1, 5, 6], [1, 6, 2]].flat();
  const attributes = { POSITION: draft.addNumbers(spots, 3), TEXCOORD_0: draft.addNumbers(Array.from({ length: 16 }, (_, at) => (at % 4) / 4), 2) };
  draft.gltf.materials.push({ name: "wood", pbrMetallicRoughness: { baseColorFactor: [0.5, 0.3, 0.2, 1] } });
  draft.gltf.meshes.push({ primitives: [{ attributes, indices: draft.addNumbers(indices, 1, "short"), material: 0 }] });
  draft.gltf.nodes.push({ mesh: 0 });
  return draft;
}

/// Заголовок PNG потрібного розміру: для перевірок, які не доходять до розпакування.
export function buildPngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(64);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}

type Joint = { name: string; parent: string | null; at: [number, number, number] };
/// Людина в T-позі: по кубику на кожну кістку, кубик тримається лише за неї.
export function draftMannequin(joints: readonly Joint[], change: (spot: [number, number, number]) => number[] = (spot) => spot): GlbDraft {
  const draft = new GlbDraft();
  const CORNERS = [[0, 0, 0], [0.02, 0, 0], [0, 0.02, 0], [0, 0, 0.02]];
  const spots = joints.flatMap(({ at }) => CORNERS.flatMap((corner) => change(at.map((value, axis) => value + corner[axis]) as [number, number, number])));
  const indices = joints.flatMap((_, joint) => [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].flat().map((corner) => joint * 4 + corner));
  const attributes = {
    POSITION: draft.addNumbers(spots, 3), JOINTS_0: draft.addNumbers(joints.flatMap((_, joint) => CORNERS.flatMap(() => [joint, 0, 0, 0])), 4, "short"),
    WEIGHTS_0: draft.addNumbers(joints.flatMap(() => CORNERS.flatMap(() => [1, 0, 0, 0])), 4),
  };
  const heads = joints.map(({ at }) => change(at));
  joints.forEach(({ name, parent }, joint) => {
    const holder = joints.findIndex((one) => one.name === parent);
    const children = joints.flatMap((one, at) => (one.parent === name ? [at] : []));
    draft.gltf.nodes.push({ name, children, translation: heads[joint].map((value, axis) => value - (holder < 0 ? 0 : heads[holder][axis])) });
  });
  const inverse = heads.flatMap(([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]);
  draft.gltf.skins.push({ joints: joints.map((_, at) => at), inverseBindMatrices: draft.addNumbers(inverse, 16) });
  draft.gltf.meshes.push({ primitives: [{ attributes, indices: draft.addNumbers(indices, 1, "short") }] });
  draft.gltf.nodes.push({ mesh: 0, skin: 0 });
  return draft;
}

const side = (name: string, parent: string, [x, y, z]: [number, number, number], write: (side: "Left" | "Right", name: string) => string, middle = false): Joint[] =>
  (["Left", "Right"] as const).map((hand) => ({ name: write(hand, name), parent: middle ? parent : write(hand, parent), at: [hand === "Left" ? x : -x, y, z] }));

/// Імена й пропорції, як у скелетів Mixamo.
export function listMixamoJoints(write = (hand: "Left" | "Right", name: string) => `mixamorig:${hand}${name}`, plain = (name: string) => `mixamorig:${name}`): Joint[] {
  return [
    { name: plain("Hips"), parent: null, at: [0, 1, 0] }, { name: plain("Spine"), parent: plain("Hips"), at: [0, 1.1, 0] }, { name: plain("Spine1"), parent: plain("Spine"), at: [0, 1.2, 0] },
    { name: plain("Spine2"), parent: plain("Spine1"), at: [0, 1.3, 0] }, { name: plain("Neck"), parent: plain("Spine2"), at: [0, 1.5, 0] }, { name: plain("Head"), parent: plain("Neck"), at: [0, 1.6, 0] },
    ...side("Shoulder", plain("Spine2"), [0.06, 1.42, 0], write, true), ...side("Arm", "Shoulder", [0.18, 1.42, 0], write), ...side("ForeArm", "Arm", [0.45, 1.42, 0], write), ...side("Hand", "ForeArm", [0.7, 1.42, 0], write),
    ...side("HandThumb1", "Hand", [0.73, 1.41, 0.03], write), ...side("HandThumb2", "HandThumb1", [0.76, 1.4, 0.05], write),
    ...side("HandMiddle1", "Hand", [0.8, 1.42, 0], write), ...side("HandMiddle2", "HandMiddle1", [0.83, 1.42, 0], write),
    ...side("UpLeg", plain("Hips"), [0.1, 0.95, 0], write, true), ...side("Leg", "UpLeg", [0.1, 0.5, 0], write), ...side("Foot", "Leg", [0.1, 0.08, 0], write), ...side("ToeBase", "Foot", [0.1, 0.01, 0.12], write),
  ];
}
