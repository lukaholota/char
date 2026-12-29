import type { NodeEdits } from "../edit/document";
import type { WallNode, WorldDocument, WorldNode, WorldSettings, WorldUnderlay } from "../nodes";
import { isOwnLayer, isWallKey, matchWalls, printNode } from "./flat-source";
import type { FlatSource, FlatTaken } from "./scene";

/// Свіже перенесення тієї самої 2D-сцени: складає сервер, порівнює редактор.
export type FlatFresh = { nodes: WorldNode[] } & Pick<FlatSource, "size" | "taken">;

/// both — змінено в 2D і в 3D; goneIn2d — у 2D речі вже немає; goneIn3d — майстер прибрав її з 3D, а в 2D вона змінилась.
export type FlatDispute = { key: string; reason: "both" | "goneIn2d" | "goneIn3d"; mine: WorldNode[]; theirs: WorldNode[]; isTakenByDefault: boolean };
/// redrawn — у 2D річ та сама, а 3D-вигляд інший: змінилось саме перенесення або сусідні речі. absent — прибрані з 3D: не повертаються.
export type FlatChanges = { added: number; updated: number; redrawn: number; absent: number; isResized: boolean; disputes: FlatDispute[]; edits: Edits[]; taken: FlatTaken[] };

type Edits = { put: WorldNode[]; remove: string[] };
type Row = { id: string; key: string; print: string; rowPrint: string };
type Pair = { was?: Row; now?: Row };
type Present = ReadonlyMap<string, WorldNode>;

/// Три боки: 2D минулого разу (source), 2D зараз (fresh) і 3D зараз (nodes).
export function findFlatChanges(nodes: readonly WorldNode[], source: FlatSource, fresh: FlatFresh): FlatChanges {
  const [present, coming] = [indexNodes(nodes), indexNodes(fresh.nodes)];
  const [before, now] = [source.taken.map(readRow), fresh.taken.map(readRow)];
  const sameWalls = matchWalls(listWallKeys(before), listWallKeys(now));
  const [old, next] = [groupRows(before, ({ key }) => key), groupRows(now, ({ key }) => sameWalls.get(key) ?? (isWallKey(key) ? `${key}*` : key))];
  const changes: FlatChanges = { added: 0, updated: 0, redrawn: 0, absent: 0, isResized: !isSameSize(source.size, fresh.size), disputes: [], edits: [], taken: [] };
  for (const key of new Set([...old.keys(), ...next.keys()])) {
    const pairs = pairRows(old.get(key) ?? [], next.get(key) ?? [], present, coming);
    changes.taken.push(...pairs.flatMap(({ was, now: row }): FlatTaken[] => (row ? [[was?.id ?? row.id, row.key, row.print, row.rowPrint]] : [])));
    if (isOwnLayer(key)) judgeOwnLayer(pairs, present, coming, changes);
    else judgeThing(key, pairs, present, coming, changes);
  }
  return changes;
}

export const hasFlatChanges = ({ added, updated, redrawn, isResized, disputes }: FlatChanges) => added + updated + redrawn + disputes.length > 0 || isResized;

/// Одна правка — одне «Скасувати»: разом із вузлами повертається й звʼязок. picked — суперечки, де майстер узяв версію з 2D.
export function buildPullEdits({ settings }: WorldDocument, source: FlatSource, fresh: FlatFresh, changes: FlatChanges, picked: ReadonlySet<string>): NodeEdits {
  const chosen = changes.disputes.filter(({ key }) => picked.has(key)).map(({ mine, theirs }) => replaceNodes(mine, theirs));
  const edits = [...changes.edits, ...chosen];
  return { put: edits.flatMap(({ put }) => put), remove: edits.flatMap(({ remove }) => remove), settings: { ...resizeUnderlay(settings, source.size, fresh.size), source: { ...source, size: fresh.size, taken: changes.taken } } };
}

function judgeThing(key: string, pairs: readonly Pair[], present: Present, coming: Present, changes: FlatChanges): void {
  if (!pairs.some(isPairChanged)) {
    if (pairs.every(({ was }) => was && !present.has(was.id))) changes.absent += 1;
    return;
  }
  const mine = pairs.flatMap(({ was }) => (was && present.get(was.id)) ?? []);
  const theirs = pairs.flatMap((pair) => buildComing(pair, present, coming));
  const [isNew, isGone] = [pairs.every(({ was }) => !was), pairs.every(({ now }) => !now)];
  const isRowChanged = pairs.find(({ was }) => was)?.was?.rowPrint !== pairs.find(({ now }) => now)?.now?.rowPrint;
  const dispute = (reason: FlatDispute["reason"], isTakenByDefault = false) => { changes.disputes.push({ key, reason, mine, theirs, isTakenByDefault }); };
  const isTouched = pairs.some((pair) => isPairTouched(pair, present));
  if (!isNew && !mine.length) {
    if (isGone) return;
    if (isRowChanged) dispute("goneIn3d");
    else changes.absent += 1;
  } else if (isGone) dispute("goneIn2d", !isTouched);
  else if (isTouched) {
    if (isRowChanged) dispute("both");
  } else {
    changes[isNew ? "added" : isRowChanged ? "updated" : "redrawn"] += 1;
    changes.edits.push(replaceNodes(mine, theirs));
  }
}

/// Стелі, смолоскипи й осип додала сама 3D-сцена: чіпані лишаються як є, нечіпані мовчки йдуть за стінами. Майстер прибрав увесь шар — він не повертається.
function judgeOwnLayer(pairs: readonly Pair[], present: Present, coming: Present, changes: FlatChanges): void {
  const old = pairs.flatMap(({ was }) => was ?? []);
  const isLayerRemoved = old.length > 0 && old.every(({ id }) => !present.has(id));
  for (const pair of pairs) {
    if (!isPairChanged(pair) || isPairTouched(pair, present) || (!pair.was && isLayerRemoved)) continue;
    changes.redrawn += 1;
    changes.edits.push(replaceNodes(pair.was ? [present.get(pair.was.id)!] : [], buildComing(pair, present, coming)));
  }
}

const isPairChanged = ({ was, now }: Pair) => was?.print !== now?.print;
function isPairTouched({ was }: Pair, present: Present): boolean {
  const node = was && present.get(was.id);
  return was !== undefined && (!node || printNode(node) !== was.print);
}

/// Спершу однакові, далі найближчі того самого виду, а решту нових — на місце вже прибраних: інакше прибране повернулося б як нове.
function pairRows(before: readonly Row[], now: readonly Row[], present: Present, coming: Present): Pair[] {
  const left = [...before];
  const take = (row: Row | undefined) => (row ? left.splice(left.indexOf(row), 1)[0] : undefined);
  const matched = new Map<Row, Row>();
  const match = (find: (row: Row) => Row | undefined) => {
    for (const row of now) {
      const old = matched.has(row) ? undefined : take(find(row));
      if (old) matched.set(row, old);
    }
  };
  match(({ print }) => left.find((old) => old.print === print));
  match(({ id }) => findNearest(coming.get(id)!, left, present));
  match(() => left.find((old) => !present.has(old.id)));
  return [...now.map((row): Pair => ({ now: row, was: matched.get(row) })), ...left.map((was): Pair => ({ was }))];
}

function findNearest(node: WorldNode, rows: readonly Row[], present: Present): Row | undefined {
  const near = rows.flatMap((row) => {
    const other = present.get(row.id);
    return other?.kind === node.kind ? [{ row, far: Math.hypot(...node.at.map((value, axis) => value - other.at[axis])) }] : [];
  });
  return near.sort((a, b) => a.far - b.far)[0]?.row;
}

/// Свіжий вузол стає на місце старого: id, група, поверх і замок лишаються, тож звʼязки 3D-сцени цілі.
function buildComing({ was, now }: Pair, present: Present, coming: Present): WorldNode[] {
  if (!now) return [];
  const node = coming.get(now.id)!;
  const mine = was && present.get(was.id);
  if (!mine) return [{ ...node, id: was?.id ?? node.id }];
  const { id, group, level, isLocked } = mine;
  const kept = { id, ...(group !== undefined && node.group === undefined && { group }), ...(level !== undefined && { level }), ...(isLocked && { isLocked }) };
  return [node.kind === "wall" && mine.kind === "wall" ? { ...node, ...kept, openings: keepOpenings(node, mine) } : { ...node, ...kept }];
}

/// Двері впізнаємо за місцем: на їхній ключ посилаються важелі й стан гри.
function keepOpenings({ openings }: WallNode, mine: WallNode): WallNode["openings"] {
  const left = [...mine.openings];
  return openings.map((opening) => {
    const [near] = left.filter(({ kind, at }) => kind === opening.kind && Math.abs(at - opening.at) < opening.width).sort((a, b) => Math.abs(a.at - opening.at) - Math.abs(b.at - opening.at));
    if (!near) return opening;
    left.splice(left.indexOf(near), 1);
    return { ...opening, id: near.id, isOpen: near.isOpen };
  });
}

function replaceNodes(mine: readonly WorldNode[], theirs: WorldNode[]): Edits {
  const kept = new Set(theirs.map(({ id }) => id));
  return { put: theirs, remove: mine.map(({ id }) => id).filter((id) => !kept.has(id)) };
}

/// Мапа стала ширшою чи вужчою: картинка-підлога росте разом із речами, навіть якщо майстер її посунув.
function resizeUnderlay(settings: WorldSettings, [width, depth]: FlatSource["size"], [nextWidth, nextDepth]: FlatSource["size"]): WorldSettings {
  if (!settings.underlay || isSameSize([width, depth], [nextWidth, nextDepth])) return settings;
  const { size, center } = settings.underlay;
  const stretch = ([x, z]: WorldUnderlay["size"]): WorldUnderlay["size"] => [Math.round((x * nextWidth) / width), Math.round((z * nextDepth) / depth)];
  return { ...settings, underlay: { ...settings.underlay, size: stretch(size), center: stretch(center) } };
}

const readRow = ([id, key, print, rowPrint]: FlatTaken): Row => ({ id, key, print, rowPrint });
const listWallKeys = (rows: readonly Row[]) => rows.map(({ key }) => key).filter(isWallKey);
const isSameSize = (a: FlatSource["size"], b: FlatSource["size"]) => a[0] === b[0] && a[1] === b[1];
const indexNodes = (nodes: readonly WorldNode[]): Present => new Map(nodes.map((node) => [node.id, node]));

function groupRows(rows: readonly Row[], findKey: (row: Row) => string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(findKey(row), [...(groups.get(findKey(row)) ?? []), row]);
  return groups;
}
