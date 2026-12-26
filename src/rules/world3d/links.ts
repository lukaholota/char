import type { WorldProblem } from "./inspect";
import { listIncomingPortals } from "./mechanisms";
import { buildOpeningKey, type PropNode, type WorldNode, type ZoneNode } from "./nodes";

type Finding = Omit<WorldProblem, "nodeId">;

/// Цілі порталів, спусків, виходів і важелів. Чи є сцена виходу в кампанії, знає лише сервер.
export function inspectLinks(nodes: readonly WorldNode[]): WorldProblem[] {
  const zones = nodes.filter((node): node is ZoneNode => node.kind === "zone");
  const pulled = new Set(nodes.flatMap(listPullableKeys));
  return nodes.flatMap((node) => {
    const findings = listFindings(node, zones, pulled);
    return findings.map((finding) => ({ ...finding, nodeId: node.id }));
  });
}

function listFindings(node: WorldNode, zones: readonly ZoneNode[], pulled: ReadonlySet<string>): Finding[] {
  if (node.kind === "zone") return [...inspectTarget(node, zones), ...inspectTrap(node)];
  return node.kind === "prop" ? inspectPulls(node, pulled) : [];
}

const inspectTrap = ({ name, use, trap }: ZoneNode): Finding[] =>
  use === "trap" && trap && (trap.save === undefined) !== (trap.dc === undefined) ? [{ level: "error", text: `${name ?? "Пастка"}: рятунок і СК вказують лише разом` }] : [];

/// Що може перемикати важіль: двері й вікна, люки, лампи.
export function listPullableKeys(node: WorldNode): string[] {
  if (node.kind === "wall") return node.openings.flatMap((opening) => (opening.kind === "arch" ? [] : [buildOpeningKey(node.id, opening.id)]));
  return node.kind === "hatch" || node.kind === "light" ? [node.id] : [];
}

const LINK_NAMES = { portal: "Портал", descent: "Спуск", exit: "Вихід" } as const;
const isLinkUse = (use: ZoneNode["use"]): use is keyof typeof LINK_NAMES => use in LINK_NAMES;

function inspectTarget(zone: ZoneNode, zones: readonly ZoneNode[]): Finding[] {
  const { id, name, use, target } = zone;
  if (!isLinkUse(use)) return [];
  const title = name ?? LINK_NAMES[use];
  if (!target) return inspectReturn(title, use === "portal" ? listIncomingPortals(zone, zones) : []);
  if (use === "exit") return "scene" in target ? [] : [{ level: "error", text: `${title}: вихід веде в сцену, а вказано зону` }];
  if (!("zone" in target)) return [{ level: "error", text: `${title}: веде в зону цього світу, а вказано сцену` }];
  if (target.zone === id) return [{ level: "error", text: `${title}: веде сам у себе` }];
  return zones.some((other) => other.id === target.zone) ? [] : [{ level: "error", text: `${title}: зони, куди веде, більше немає` }];
}

/// Портал без власної цілі веде назад у той, що веде до нього.
function inspectReturn(title: string, [first, ...rest]: readonly ZoneNode[]): Finding[] {
  if (!first) return [{ level: "warning", text: `${title}: не вказано, куди веде` }];
  return rest.length ? [{ level: "warning", text: `${title}: сюди ведуть кілька порталів, назад — лише до «${first.name ?? first.id}»` }] : [];
}

function inspectPulls({ name, pulls }: PropNode, pulled: ReadonlySet<string>): Finding[] {
  if (!pulls) return [];
  const title = name ?? "Важіль";
  if (!pulls.length) return [{ level: "warning", text: `${title}: нічого не перемикає` }];
  return pulls.every((key) => pulled.has(key)) ? [] : [{ level: "error", text: `${title}: однієї з речей, які він перемикає, більше немає` }];
}
