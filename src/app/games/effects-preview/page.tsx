import { notFound } from "next/navigation";

import { EffectsPreview } from "./EffectsPreview";

export const dynamic = "force-dynamic";

export default function EffectsPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return <EffectsPreview />;
}
