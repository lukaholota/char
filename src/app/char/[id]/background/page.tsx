import { OriginChangePage } from "@/lib/components/originChange/OriginChangePage";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OriginChangePage kind="background" params={params} />;
}
