import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { listPullableKeys } from "@/rules/world3d/links";
import { buildOpeningKey, WORLD_LIMITS, type PropNode, type WorldNode, type ZoneNode } from "@/rules/world3d/nodes";
import { isInsideVolume } from "@/rules/world3d/space";
import type { ScreenSpot } from "../../session/world-picker";
import { nameNode } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool } from "../editor-tool";
import { patchNode } from "../look";
import { drawLinks, findPulled } from "../node-links";
import type { WorldEditor } from "../world-editor";

/// Дотиком на місці кажуть, куди веде вибрана зона або що перемикає вибраний важіль. Зоні досить одного дотику, важелю — скільки треба.
export class LinkTool implements EditorTool {
  private spot: ScreenSpot | null = null;

  constructor(private readonly editor: WorldEditor, private readonly sourceId: string) {}

  get hint() {
    return this.source?.kind === "prop" ? "Натискайте двері, вікна, люки й лампи, які він перемикає. Ще раз — прибрати. «Готово» — завершити." : "Натисніть зону, куди веде ця. Escape — передумати.";
  }

  hover = (spot: ScreenSpot | null) => { this.spot = spot; };

  tap = (spot: ScreenSpot) => {
    const { source, editor } = this;
    if (source?.kind === "zone") return this.pointZone(source, spot);
    if (source?.kind === "prop") return this.togglePulled(source, spot);
    editor.returnTool();
  };

  finish = () => this.editor.returnTool();
  cancel = () => {
    this.editor.returnTool();
    return true;
  };

  draw = (ink: EditorInk) => {
    const { source, editor, spot } = this;
    if (!source) return;
    ink.box(findNodeBox(source));
    if (source.kind === "zone") for (const zone of this.listZones()) {
      ink.box(findNodeBox(zone), { color: INK.quiet, width: 1.5 });
      ink.label(findNodeBox(zone).center, nameNode(zone));
    }
    drawLinks(ink, editor, source);
    const key = source.kind === "prop" && spot ? this.findKey(spot) : null;
    const pulled = key && findPulled(editor.document.nodes, key);
    if (!pulled) return;
    ink.box(pulled.box, { color: INK.warm, width: 3 });
    ink.label(pulled.box.center, pulled.name);
  };

  private get source() { return this.editor.findNode(this.sourceId); }
  private listZones = () => this.editor.shownNodes.filter((node): node is ZoneNode => node.kind === "zone" && node.id !== this.sourceId);

  private pointZone(source: ZoneNode, spot: ScreenSpot) {
    const { editor } = this;
    const zones = this.listZones();
    const marked = editor.eye.pick(spot, zones);
    const point = editor.findPlace(spot);
    const zone = zones.find(({ id }) => id === marked?.id) ?? (point && zones.filter((known) => isInsideVolume(known, point)).sort((a, b) => a.size[0] * a.size[2] - b.size[0] * b.size[2])[0]);
    if (!zone) return editor.notify("Тут немає іншої зони. Поставте її інструментом «Зони» або виберіть зі списку.", true);
    editor.returnTool();
    editor.commit("Куди веде", { put: [patchNode(source, { target: { zone: zone.id } })] });
  }

  private togglePulled(lever: PropNode, spot: ScreenSpot) {
    const { editor } = this;
    const key = this.findKey(spot);
    if (!key) return editor.notify("Важіль перемикає двері, вікна, люки й лампи. Натисніть одне з них.", true);
    const known = lever.pulls ?? [];
    if (!known.includes(key) && known.length >= WORLD_LIMITS.pulls) return editor.notify(`Один важіль перемикає щонайбільше ${WORLD_LIMITS.pulls} речей.`, true);
    editor.commit("Що перемикає важіль", { put: [patchNode(lever, { pulls: known.includes(key) ? known.filter((other) => other !== key) : [...known, key] })] });
  }

  private findKey(spot: ScreenSpot): string | null {
    const pullable = this.editor.shownNodes.filter((node: WorldNode) => listPullableKeys(node).length > 0);
    const keys = new Set(pullable.flatMap(listPullableKeys));
    const marked = this.editor.eye.pick(spot, pullable);
    return [...(marked ? [marked] : []), ...this.editor.eye.listPicks(spot, pullable)].map(({ id, openingId }) => (openingId ? buildOpeningKey(id, openingId) : id)).find((key) => keys.has(key)) ?? null;
  }
}
