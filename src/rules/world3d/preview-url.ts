/// Картинки малює scripts/world-previews/render.ts зі справжньої сцени.
export type PreviewKind = "map" | "library" | "set";

export const findPreviewUrl = (kind: PreviewKind, id: string) => `/world3d/previews/${kind}-${id}.webp`;
