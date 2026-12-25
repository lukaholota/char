import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import * as roomFileRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/assets/[assetId]/[version]/[file]/route";
import * as grantRoute from "@/app/api/game-sessions/[id]/world-assets/[assetId]/route";
import * as assetRoute from "@/app/api/world-assets/[assetId]/route";
import * as libraryRoute from "@/app/api/world-assets/route";
import type { AssetVersion } from "@/rules/world3d/assets/asset-address";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import type { AssetNode, WorldNode } from "@/rules/world3d/nodes";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import type { AssetLibrary, UploadedAsset } from "@/server/db/world-assets";
import { saveModel } from "@/server/media/world3d/save-model";
import { draftBox } from "../rules/world3d/assets/build-glb";
import { edit, type Mill } from "./game-world-setup";
import { signedIn } from "./signed-in";

export function openAssetFolder(name: string) {
  const path = mkdtempSync(join(tmpdir(), `${name}-`));
  const models = join(path, "models");
  return {
    path,
    listModels: () => (existsSync(models) ? readdirSync(models) : []),
    clear: () => rmSync(models, { recursive: true, force: true }),
    close: () => rmSync(path, { recursive: true, force: true }),
  };
}

/// Різний колір — різний файл: інакше повтор повернув би ту саму версію.
export const buildBox = (shade = 0.5) => {
  const draft = draftBox();
  draft.gltf.materials[0] = { name: "wood", pbrMetallicRoughness: { baseColorFactor: [shade, 0.3, 0.2, 1] } };
  return draft.build();
};

export const DETAILS = { name: "Ящик", author: "Майстер", sourceUrl: null, license: "own" } as const;
type NewModel = { shade?: number; assetId?: number | null; purpose?: AssetPurpose; thumbnail?: Uint8Array | null };
export async function addModel(userId: number, { shade = 0.5, assetId = null, purpose = "prop", thumbnail = null }: NewModel = {}): Promise<AssetVersion> {
  const reply = await saveModel({ userId, assetId, purpose, details: { ...DETAILS }, fit: DEFAULT_FITS[purpose], thumbnail, bytes: buildBox(shade) });
  if (!reply.ok) throw new Error(reply.message);
  return { assetId: reply.asset.assetId, version: reply.asset.version };
}

export const placed = (asset: AssetVersion, id = "statue", extra: Partial<AssetNode> = {}): AssetNode => ({ id, kind: "asset", at: [-17_000, 0, 5400], yaw: 0, ...asset, size: [2000, 1000, 1000], scale: 1, ...extra });

export async function saveNodes(mill: Mill, docs: readonly WorldNode[], userId = mill.gm.id) {
  return saveWorldDraft(mill.sessionId, userId, mill.sceneId, docs.map((doc) => edit(doc.id, null, doc)), null);
}
export async function publish(mill: Mill) {
  const { draftRevision } = await prisma.gameWorld.findFirstOrThrow({ where: { sceneId: mill.sceneId } });
  const reply = await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, draftRevision);
  if (!reply.ok) throw new Error(JSON.stringify(reply));
}

export type FileReply = { status: number; cache: string | null; tag: string | null; text: string };
export const readFileReply = async (response: Response): Promise<FileReply> => ({ status: response.status, cache: response.headers.get("Cache-Control"), tag: response.headers.get("ETag"), text: await response.text() });
export const NOT_FOUND: FileReply = { status: 404, cache: "no-store, private", tag: null, text: '{"error":"bad_asset"}' };

export async function getFile(target: { sessionId: number; sceneId: number }, userId: number | null, { assetId, version }: AssetVersion, file = "0.glb", knownTag?: string | null): Promise<FileReply> {
  signedIn.userId = userId;
  const params = { id: String(target.sessionId), sceneId: String(target.sceneId), assetId: String(assetId), version: String(version), file };
  return readFileReply(await roomFileRoute.GET(new NextRequest("http://localhost/file", knownTag ? { headers: { "If-None-Match": knownTag } } : {}), { params: Promise.resolve(params) }));
}

export async function changeGrant(method: "PUT" | "DELETE", sessionId: number, userId: number, assetId: number): Promise<number> {
  signedIn.userId = userId;
  return (await grantRoute[method](new NextRequest("http://localhost/grant", { method }), { params: Promise.resolve({ id: String(sessionId), assetId: String(assetId) }) })).status;
}

export async function readLibrary(userId: number): Promise<AssetLibrary> {
  signedIn.userId = userId;
  return (await (await libraryRoute.GET()).json()) as AssetLibrary;
}

const FORM = { purpose: "prop", fit: JSON.stringify(DEFAULT_FITS.prop), name: "Ящик", author: "Майстер", sourceUrl: "", license: "own", rightsConfirmed: "yes" };
export async function upload(userId: number | null, bytes: Uint8Array | null, change: Partial<typeof FORM> = {}, assetId: number | null = null, thumbnail: Uint8Array | null = null) {
  signedIn.userId = userId;
  const form = new FormData();
  for (const [name, value] of Object.entries({ ...FORM, ...change })) form.set(name, value);
  if (bytes) form.set("file", new File([bytes as Uint8Array<ArrayBuffer>], "../../../etc/passwd.glb"));
  if (thumbnail) form.set("thumbnail", new File([thumbnail as Uint8Array<ArrayBuffer>], "thumb.png"));
  const request = new NextRequest("http://localhost/upload", { method: "POST", body: form });
  const response = assetId === null ? await libraryRoute.POST(request) : await assetRoute.POST(request, { params: Promise.resolve({ assetId: String(assetId) }) });
  return { status: response.status, body: (await response.json()) as Partial<UploadedAsset> & { error?: string; message?: string } };
}
