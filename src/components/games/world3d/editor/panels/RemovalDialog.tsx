import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { listAllDependents } from "@/rules/world3d/edit/dependents";
import { countThings, nameNode } from "../editor-names";
import { findRemovalDependents, finishRemoval, type Removal } from "../editor-removal";
import { useEditor, useEditorState } from "./use-editor";

const ROWS_SHOWN = 40;

export function RemovalDialog() {
  const editor = useEditor();
  const removal = useEditorState((state) => state.removal);
  return (
    <Dialog open={removal !== null} onOpenChange={(isOpen) => (isOpen ? undefined : editor.store.setState({ removal: null }))}>
      {removal ? <RemovalChoice removal={removal} /> : null}
    </Dialog>
  );
}

function RemovalChoice({ removal }: { removal: Removal }) {
  const editor = useEditor();
  useEditorState((state) => state.document);
  const found = findRemovalDependents(editor, removal);
  const { standing, stairs, creatures } = found;
  const names = countNames(listAllDependents(found).map(nameNode));
  const finish = (choice: "move" | "together") => finishRemoval(editor, removal, choice);
  return (
    <DialogContent showClose={false} className="max-w-sm gap-4">
      <div className="grid gap-2">
        <DialogTitle className="normal-case leading-7 tracking-normal">Видалити {removal.name}?</DialogTitle>
        <DialogDescription className="text-sm text-slate-300">{names.length ? `Без опори лишиться ${countThings(listAllDependents(found).length)}:` : creatures.length ? "На цьому хтось стоїть." : "Одне скасування поверне все."}</DialogDescription>
      </div>
      {names.length ? (
        <ul aria-label="Що лишиться без опори" tabIndex={0} className="max-h-40 overflow-y-auto overscroll-contain rounded-xl bg-white/5 px-3 py-2 text-sm text-slate-200">
          {names.slice(0, ROWS_SHOWN).map(([name, count]) => <li key={name} className="py-0.5">{name}{count > 1 ? ` × ${count}` : ""}</li>)}
          {names.length > ROWS_SHOWN ? <li className="py-0.5 text-slate-400">та інше</li> : null}
        </ul>
      ) : null}
      {removal.losesRoof ? <p className="text-sm text-slate-300">Дах тримався лише на цих стінах, тож зникне разом із ними.</p> : null}
      {stairs.length ? <p className="text-sm text-slate-300">Сходи, що стоять нижче, під час перенесення лишаться на місці й нікуди не вестимуть.</p> : null}
      {creatures.length ? <p className="text-sm text-slate-300">Тут стоять: {creatures.join(", ")}. Їх редактор не чіпає: під час публікації запропонує відсунути на вільне місце.</p> : null}
      <div className="grid gap-2">
        <Button type="button" className="h-11" onClick={() => finish("move")}>{standing.length ? "Перенести на іншу опору" : names.length || creatures.length ? "Видалити, решту лишити" : "Видалити"}</Button>
        {names.length ? <Button type="button" variant="destructive" className="h-11" onClick={() => finish("together")}>Видалити разом</Button> : null}
        <Button type="button" variant="outline" className="h-11" onClick={() => editor.store.setState({ removal: null })}>Скасувати</Button>
      </div>
    </DialogContent>
  );
}

function countNames(names: readonly string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts];
}
