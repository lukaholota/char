import { useEffect, useMemo, useState } from "react";
import { DEFAULT_FITS, type AssetFit } from "@/rules/world3d/assets/fit-model";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import type { LibraryAsset } from "@/server/db/world-assets";
import { DEFAULT_MESH_LOOK, type MeshLook } from "../../assets/convert-mesh";
import { findModelFile } from "../../assets/open-model-files";
import { checkUpload, openUpload, type OpenedModel } from "../../assets/prepare-upload";
import { draftDetails, type Draft } from "./use-upload";

export type ImportState = ReturnType<typeof useImport>;

const NO_FILES: readonly File[] = [];
const NO_DETAILS: Draft = { name: "", author: "", sourceUrl: "", license: "own" };
/// STL майже завжди з друку (міліметри, Z угору), OBJ — з 3D-редактора (метри, Y угору).
const guessMeshLook = (files: readonly File[]): MeshLook => (findModelFile(files)?.kind === "obj" ? { ...DEFAULT_MESH_LOOK, unit: "m", up: "y" } : DEFAULT_MESH_LOOK);
const readTitle = (files: readonly File[]) => findModelFile(files)?.file.name.replace(/\.[^.]+$/, "").slice(0, 80) ?? "";
/// Найстаріші звіти не пишуть, як модель вирівняно.
export const readFit = ({ purpose, report }: LibraryAsset): AssetFit => (report.fit as AssetFit | undefined) ?? DEFAULT_FITS[purpose];

/// Файл читається один раз, а перевірка повторюється після кожної зміни розміру: та сама, що й на сервері. known — модель, яка дістане нову версію: її назва, права й розмір лишаються.
export function useImport(purposes: readonly AssetPurpose[], known: LibraryAsset | null) {
  const [files, setFiles] = useState(NO_FILES);
  const [mesh, setMesh] = useState<MeshLook>(DEFAULT_MESH_LOOK);
  const [purpose, setPurpose] = useState(known?.purpose ?? purposes[0]);
  const [fit, setFit] = useState<AssetFit>(known ? readFit(known) : DEFAULT_FITS[purposes[0]]);
  const [details, setDetails] = useState<Draft>(known ? draftDetails(known) : NO_DETAILS);
  const [hasRights, setHasRights] = useState(false);
  const opened = useOpenedFile(files, mesh);
  const checked = useMemo(() => (opened?.ok ? checkUpload(opened.bytes, purpose, fit) : null), [opened, purpose, fit]);
  return {
    files, mesh, purpose, fit, details, hasRights, opened, checked, setMesh, setFit, setHasRights,
    problem: opened && !opened.ok ? opened.reason : checked && !checked.ok ? checked.reason : null,
    retry: opened && !opened.ok ? opened.retry : undefined,
    openAgain: () => setFiles([...files]),
    choose: (next: readonly File[]) => {
      if (!next.length) return;
      setFiles(next);
      setMesh(guessMeshLook(next));
      setFit(known ? readFit(known) : DEFAULT_FITS[purpose]);
      if (!known) setDetails((before) => ({ ...before, name: readTitle(next) }));
      setHasRights(false);
    },
    choosePurpose: (next: AssetPurpose) => (setPurpose(next), setFit(DEFAULT_FITS[next])),
    describe: (change: Partial<Draft>) => setDetails((before) => ({ ...before, ...change })),
  };
}

function useOpenedFile(files: readonly File[], mesh: MeshLook): OpenedModel | null {
  const [opened, setOpened] = useState<OpenedModel | null>(null);
  useEffect(() => {
    setOpened(null);
    if (!files.length) return;
    let isCurrent = true;
    void openUpload(files, mesh).then((reply) => isCurrent && setOpened(reply));
    return () => void (isCurrent = false);
  }, [files, mesh]);
  return opened;
}
