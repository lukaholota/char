"use client";

import { RefreshCw } from "lucide-react";
import type { AssetNode } from "@/rules/world3d/nodes";
import { changeNodes } from "../../editor/editor-actions";
import { PanelButton } from "../../editor/panels/fields";
import { useEditor } from "../../editor/panels/use-editor";
import { useNewerVersion } from "./newer-version";
import { MAX_SIDE_MM } from "./scene-side";

/// Версія й розмір міняються разом одним кроком, тож Ctrl+Z повертає обидва.
export function NodeModelUpdate({ node }: { node: AssetNode }) {
  const editor = useEditor();
  const newer = useNewerVersion(editor.session.context.world.sessionId, node);
  if (!newer) return null;
  const { version, report: { sizeMm: size } } = newer;
  const isTooBig = Math.max(...size) > MAX_SIDE_MM;
  const update = () => void changeNodes(editor, "Оновлення моделі", [node], (known) => (known.kind === "asset" ? { ...known, version, size } : known));
  return (
    <>
      <PanelButton icon={RefreshCw} isDisabled={isTooBig || node.isLocked} onClick={update}>Оновити до версії {version}</PanelButton>
      {isTooBig ? <p className="text-sm text-slate-400">Версія {version} більша за 60 м, і сцена її не вмістить.</p> : null}
    </>
  );
}
