"use client";

import { makeRandomId } from "@/rules/world3d/edit/document";
import type { AssetNode } from "@/rules/world3d/nodes";
import type { LibraryAsset } from "@/server/db/world-assets";
import { startStamp } from "../../editor/editor-actions";
import { PanelPart } from "../../editor/panels/fields";
import { useEditor } from "../../editor/panels/use-editor";
import { ModelShelf } from "./ModelShelf";
import { MAX_SIDE_MM } from "./scene-side";

const buildNode = ({ assetId, version, name, report }: LibraryAsset): AssetNode => ({ id: makeRandomId("asset"), at: [0, 0, 0], yaw: 0, kind: "asset", assetId, version, size: report.sizeMm, scale: 1, name });

/// Вільно рухати й масштабувати поставлену модель уміє сам редактор.
export function OwnModels() {
  const editor = useEditor();
  const place = (model: LibraryAsset) => {
    if (Math.max(...model.report.sizeMm) > MAX_SIDE_MM) throw new Error("Модель більша за 60 м, і сцена її не вмістить. Завантажте її ще раз із меншою висотою.");
    startStamp(editor, [buildNode(model)], `«${model.name}»`);
  };
  return <PanelPart title="Мої моделі"><ModelShelf use={{ label: "Поставити на сцену", purposes: ["prop", "creature", "character"], run: place }} /></PanelPart>;
}
