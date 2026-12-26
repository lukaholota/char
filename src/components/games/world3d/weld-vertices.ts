import { BufferAttribute, BufferGeometry } from "three";

/// Вершини MeshWriter, однакові до останнього біта, стають однією. Трикутники й їхній порядок не змінюються.
export function weldVertices(geometry: BufferGeometry): BufferGeometry {
  const { kept, places } = matchVertices(geometry);
  const welded = new BufferGeometry().setIndex(new BufferAttribute(places, 1));
  for (const [name, attribute] of Object.entries(geometry.attributes)) welded.setAttribute(name, pickVertices(attribute as BufferAttribute, kept));
  return welded;
}

function matchVertices(geometry: BufferGeometry) {
  const { count } = geometry.getAttribute("position");
  const { findHash, isSame } = createReader(geometry);
  const last = 2 ** Math.ceil(Math.log2(count * 1.5 + 1)) - 1;
  const slots = new Uint32Array(last + 1);
  const [kept, places] = [new Uint32Array(count), new Uint32Array(count)];
  let total = 0;
  for (let vertex = 0; vertex < count; vertex += 1) {
    let slot = findHash(vertex) & last;
    while (slots[slot] && !isSame(kept[slots[slot] - 1], vertex)) slot = (slot + 1) & last;
    if (!slots[slot]) { kept[total] = vertex; total += 1; slots[slot] = total; }
    places[vertex] = slots[slot] - 1;
  }
  return { kept: kept.slice(0, total), places };
}

/// Порівнюємо біти, а не числа, і без проміжних копій: це найдовший крок складання.
function createReader(geometry: BufferGeometry) {
  const [spots, uvs, metas] = ["position", "uv", "meta"].map((name) => { const { array } = geometry.getAttribute(name); return new Uint32Array(array.buffer as ArrayBuffer, array.byteOffset, array.byteLength / 4); });
  const [ways, tints] = ["normal", "color"].map((name) => { const { array } = geometry.getAttribute(name); return new Uint8Array(array.buffer as ArrayBuffer, array.byteOffset, array.byteLength); });
  const metaSize = metas.length / (spots.length / 3) || 0;
  const mix = (hash: number, word: number) => { const mixed = Math.imul(hash ^ word, 0x9e3779b1); return mixed ^ (mixed >>> 15); };
  const findHash = (vertex: number) => {
    const [three, two] = [vertex * 3, vertex * 2];
    let hash = mix(mix(mix(0, spots[three]), spots[three + 1]), spots[three + 2]);
    hash = mix(mix(hash, uvs[two]), uvs[two + 1]);
    return mix(hash, ways[three] | (ways[three + 1] << 8) | (ways[three + 2] << 16) | (tints[three] << 24));
  };
  const isSame = (left: number, right: number) => {
    for (let part = 0; part < 3; part += 1) if (spots[left * 3 + part] !== spots[right * 3 + part] || ways[left * 3 + part] !== ways[right * 3 + part] || tints[left * 3 + part] !== tints[right * 3 + part]) return false;
    for (let part = 0; part < metaSize; part += 1) if (metas[left * metaSize + part] !== metas[right * metaSize + part]) return false;
    return uvs[left * 2] === uvs[right * 2] && uvs[left * 2 + 1] === uvs[right * 2 + 1];
  };
  return { findHash, isSame };
}

function pickVertices({ array, itemSize, normalized }: BufferAttribute, kept: Uint32Array): BufferAttribute {
  const picked = new (array.constructor as new (length: number) => Float32Array)(kept.length * itemSize);
  for (let vertex = 0, write = 0; vertex < kept.length; vertex += 1) for (let read = kept[vertex] * itemSize, end = read + itemSize; read < end; read += 1, write += 1) picked[write] = array[read];
  return new BufferAttribute(picked, itemSize, normalized);
}
