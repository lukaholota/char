import { BufferAttribute, BufferGeometry } from "three";
import { CREATURE_PARTS, type CreaturePart } from "@/rules/world3d/creatures/creature-recipe";
import type { CreatureFacts, CreatureMold, Detail, Layer, Shapes } from "./creature-pack";

/// Порядок відрізків індексу, як у scripts/world3d/creatures/build.py.
const SLOTS = ["body", "collar", "head", "tail", "wings"] as const;
type Slot = (typeof SLOTS)[number];
type Spot = [number, number, number];
/// Звідки береться шматок сітки: які відрізки, як пересунути й під якими номерами тепер його кістки.
type Piece = { facts: CreatureFacts; slots: readonly Slot[]; place: (spot: Spot) => Spot; bones: number[] };
type Graft = { part: CreaturePart; facts: CreatureFacts; place: (spot: Spot) => Spot; size: number };

/// Чужа частина трохи більша за місце й насунута на тіло: шов ховається під нею.
const SNUG = 1.05;
const OVERLAP = 0.16;

const listRoots = ({ neck, tail, wings }: CreatureFacts): Record<CreaturePart, string[]> => ({ head: neck.slice(0, 1), tail: tail.slice(0, 1), wings: (wings ?? []).map(({ bones }) => bones[0].name) });

/// Якій частині належить кожна кістка; батьки стоять у списку раніше за дітей.
function findOwners(facts: CreatureFacts): (CreaturePart | "body")[] {
  const roots = listRoots(facts);
  const owners: (CreaturePart | "body")[] = [];
  facts.bones.forEach(({ name, parent }) => owners.push(CREATURE_PARTS.find((part) => roots[part].includes(name)) ?? owners[parent] ?? "body"));
  return owners;
}

function planGraft(host: CreatureFacts, part: CreaturePart, facts: CreatureFacts): Graft {
  const [from, to] = [facts.sockets[part], host.sockets[part]];
  if (!from || !to) throw new Error(`Немає місця кріплення «${part}»: ${facts.name} → ${host.name}`);
  const size = (to.girth / from.girth) * (part === "wings" ? 1 : SNUG);
  const inward = part === "tail" ? OVERLAP * to.girth : part === "head" ? -OVERLAP * to.girth : 0;
  return { part, facts, size, place: ([x, y, z]) => [x * size, (y - from.at[1]) * size + to.at[1], (z - from.at[2]) * size + to.at[2] + inward] };
}

const findAnchor = (facts: CreatureFacts, part: CreaturePart) => (part === "tail" ? facts.spine[0] : facts.spine[facts.spine.length - 1]);

function joinBones(host: CreatureFacts, grafts: readonly Graft[]) {
  const replaced = new Set(grafts.map(({ part }) => part));
  const bones: CreatureFacts["bones"] = [];
  const numbers = new Map<string, number>();
  const add = (facts: CreatureFacts, keeps: (owner: CreaturePart | "body") => boolean, place: Graft["place"], anchor: (at: number) => string) => {
    const owners = findOwners(facts);
    facts.bones.forEach(({ name, parent, at }, bone) => {
      if (!keeps(owners[bone])) return;
      if (numbers.has(name)) throw new Error(`Кістка «${name}» є в обох частинах`);
      const parentName = parent < 0 ? null : keeps(owners[parent]) ? facts.bones[parent].name : anchor(bone);
      numbers.set(name, bones.length);
      bones.push({ name, at: place(at), parent: parentName ? numbers.get(parentName)! : -1 });
    });
  };
  add(host, (owner) => owner === "body" || !replaced.has(owner), (at) => at, () => host.spine[0]);
  for (const { part, facts, place } of grafts) add(facts, (owner) => owner === part, place, () => findAnchor(host, part));
  return { bones, numbers };
}

/// Вершини на межі тримаються ще й сусідньої частини: її кістку заступає найближча з нового скелета.
function mapBones(facts: CreatureFacts, keeps: (owner: CreaturePart | "body") => boolean, numbers: Map<string, number>, stand: (owner: CreaturePart | "body") => string): number[] {
  const owners = findOwners(facts);
  return facts.bones.map(({ name }, bone) => numbers.get(keeps(owners[bone]) ? name : stand(owners[bone])) ?? 0);
}

/// Гола шия виростає з хутра господаря, а не лягає поверх нього: свого коміра вона туди не несе.
const hasCoat = ({ triangles }: CreatureFacts) => Boolean(triangles[1].c?.[SLOTS.indexOf("head")]);
const listHeadSlots = (host: CreatureFacts, donor: CreatureFacts): readonly Slot[] => (hasCoat(host) && !hasCoat(donor) ? ["head"] : ["collar", "head"]);

function planPieces(host: CreatureFacts, grafts: readonly Graft[], numbers: Map<string, number>): Piece[] {
  const replaced = new Map(grafts.map((graft) => [graft.part, graft]));
  const isKept = (owner: CreaturePart | "body") => owner === "body" || !replaced.has(owner);
  const hostSlots = SLOTS.filter((slot) => slot === "collar" || isKept(slot));
  const own: Piece = { facts: host, slots: hostSlots, place: (spot) => spot, bones: mapBones(host, isKept, numbers, (owner) => listRoots(replaced.get(owner as CreaturePart)!.facts)[owner as CreaturePart][0]) };
  return [own, ...grafts.map(({ part, facts, place }): Piece => ({
    facts, place, slots: part === "head" ? listHeadSlots(host, facts) : [part], bones: mapBones(facts, (owner) => owner === part, numbers, () => findAnchor(host, part)),
  }))];
}

function joinFacts(host: CreatureFacts, grafts: readonly Graft[], bones: CreatureFacts["bones"]): CreatureFacts {
  const donor = (part: CreaturePart) => grafts.find((graft) => graft.part === part);
  const [head, tail, wings] = [donor("head"), donor("tail"), donor("wings")];
  return {
    ...host, bones, name: [host.name, ...grafts.map(({ part, facts }) => `${part}-${facts.name}`)].join("+"), step: Math.max(host.step, ...grafts.map(({ facts }) => facts.step)),
    ...(head && { neck: head.facts.neck, ears: head.facts.ears, jawOpen: head.facts.jawOpen, height: head.place([0, head.facts.height, 0])[1] }), ...(tail && { tail: tail.facts.tail }), ...(wings && { wings: wings.facts.wings }),
  };
}

const WIDTHS = { normal: 4, dye: 4, facts: 4, bones: 4, weights: 4, look: 4 } as const;
const findVertices = (piece: Piece, shape: BufferGeometry, counts: readonly number[]) => {
  const index = shape.index!.array;
  const starts = counts.reduce<number[]>((sums, count) => [...sums, sums[sums.length - 1] + count], [0]);
  return piece.slots.flatMap((slot) => Array.from(index.slice(starts[SLOTS.indexOf(slot)] * 3, starts[SLOTS.indexOf(slot) + 1] * 3)));
};

function mergeLayer(pieces: readonly Piece[], shapes: readonly Shapes[], detail: Detail, layer: Layer, step: number): BufferGeometry | null {
  const spots: number[] = [];
  const index: number[] = [];
  const columns = Object.fromEntries(Object.keys(WIDTHS).map((name) => [name, [] as number[]])) as Record<keyof typeof WIDTHS, number[]>;
  pieces.forEach((piece, at) => {
    const [shape, counts] = [shapes[at][layer], piece.facts.triangles[detail][layer]];
    if (!shape || !counts) return;
    const numbers = new Map<number, number>();
    const from = shape.attributes.position.array;
    for (const vertex of findVertices(piece, shape, counts)) {
      let number = numbers.get(vertex);
      if (number === undefined) {
        number = spots.length / 3;
        numbers.set(vertex, number);
        const spot = [0, 1, 2].map((axis) => from[vertex * 3 + axis] * piece.facts.step) as Spot;
        spots.push(...piece.place(spot).map((value) => Math.round(value / step)));
        for (const [name, width] of Object.entries(WIDTHS) as [keyof typeof WIDTHS, number][]) {
          const values = shape.attributes[name]?.array;
          if (values) for (let k = 0; k < width; k += 1) columns[name].push(name === "bones" ? piece.bones[values[vertex * width + k]] : values[vertex * width + k]);
        }
      }
      index.push(number);
    }
  });
  if (!index.length) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Int16Array.from(spots), 3));
  geometry.setAttribute("normal", new BufferAttribute(Int8Array.from(columns.normal), 4, true));
  for (const name of ["dye", "facts", "bones", "weights", "look"] as const) if (columns[name].length) geometry.setAttribute(name, new BufferAttribute(Uint8Array.from(columns[name]), 4, name === "dye" || name === "weights"));
  geometry.setIndex(new BufferAttribute(spots.length / 3 > 65535 ? Uint32Array.from(index) : Uint16Array.from(index), 1));
  return geometry;
}

/// Збирає нову модель із тіла однієї істоти та голови, хвоста чи крил інших: далі це звичайна модель, і рух її не відрізняє.
export function assembleMold(host: CreatureMold, donors: Partial<Record<CreaturePart, CreatureMold>>): CreatureMold {
  const chosen = CREATURE_PARTS.flatMap((part) => (donors[part] ? [{ part, mold: donors[part] }] : []));
  if (!chosen.length) return host;
  const grafts = chosen.map(({ part, mold }) => planGraft(host.facts, part, mold.facts));
  const { bones, numbers } = joinBones(host.facts, grafts);
  const facts = joinFacts(host.facts, grafts, bones);
  const pieces = planPieces(host.facts, grafts, numbers);
  const molds = [host, ...chosen.map(({ mold }) => mold)];
  const merge = (detail: Detail, shapes: readonly Shapes[]): Shapes => Object.fromEntries((["b", "c"] as const).flatMap((layer) => {
    const geometry = mergeLayer(pieces, shapes, detail, layer, facts.step);
    return geometry ? [[layer, geometry]] : [];
  }));
  const nears = molds.map(({ loadNear }) => loadNear);
  return {
    facts, shapes: { 1: merge(1, molds.map(({ shapes }) => shapes[1]!)), 2: merge(2, molds.map(({ shapes }) => shapes[2]!)) },
    loadNear: nears.every((load) => load !== null) ? async () => merge(0, await Promise.all(nears.map((load) => load!()))) : null,
  };
}
