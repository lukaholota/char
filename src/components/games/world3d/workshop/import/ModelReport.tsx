import type { ReactNode } from "react";
import type { ClipActs } from "@/rules/world3d/assets/clip-acts";
import type { ModelReport as FileReport } from "@/rules/world3d/assets/inspect-model";
import { writeNumber, type AssetPurpose } from "@/rules/world3d/assets/limits";
import type { PhoneLoad } from "@/rules/world3d/assets/phone-load";
import type { LibraryAsset } from "@/server/db/world-assets";
import { FieldGroup } from "../look-fields";
import { listFieldMoves } from "./field-moves";
import { listSkeletonParts } from "./skeleton-parts";

const PHONE_NAMES: Record<PhoneLoad["verdict"], string> = { easy: "легко", fair: "помітно, але прийнятно", heavy: "важко: зменште кількість або розмір текстур" };
const writeMeters = (mm: number) => (mm / 1000).toLocaleString("uk-UA", { maximumFractionDigits: mm < 100 ? 3 : mm < 1000 ? 2 : 1 });
const describeSize = ([x, y, z]: readonly number[]) => `${writeMeters(x)} × ${writeMeters(z)} м, заввишки ${writeMeters(y)} м`;

type AnyReport = LibraryAsset["report"] | FileReport;
type ReportProps = { report: AnyReport; phone?: PhoneLoad; purpose: AssetPurpose; acts?: ClipActs | null };
type Row = { name: string; value: ReactNode; isLack?: boolean };

/// Що людина дістане на полі: розмір, вага, скелет і рухи разом із тим, чого у файлі немає.
export function ModelReport({ report, phone, purpose, acts = report.acts }: ReportProps) {
  const isLiving = purpose === "character" || purpose === "creature";
  const rows: Row[] = [
    { name: "Розмір", value: describeSize(report.sizeMm) },
    { name: "Трикутники", value: writeNumber(report.triangles) },
    { name: "Матеріали й текстури", value: `${writeNumber(report.materials)} і ${writeNumber(report.textures)}` },
    ...(isLiving ? [{ name: "Кістки й форми обличчя", value: `${writeNumber(report.bones)} і ${writeNumber(report.morphs?.length ?? 0)}` }] : [{ name: "Рух", value: "не рухається" }]),
    ...(phone ? [{ name: "На телефоні", value: PHONE_NAMES[phone.verdict] }] : []),
  ];
  return (
    <>
      <FieldGroup title="Що в моделі" note={purpose === "prop" ? "Для сцени це суцільна коробка завбільшки з блакитну рамку: на схил не зійти, під аркою не пройти й крізь неї не видно, стати можна лише на рівний верх рамки. Перемикач «Крізь модель можна пройти» в редакторі прибирає перепону і для ходи, і для погляду." : null}>
        <Rows rows={rows} />
        {report.notes.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-amber-100">{report.notes.map((note) => <li key={note}>{note}</li>)}</ul> : null}
      </FieldGroup>
      {isLiving ? <SkeletonReport report={report} /> : null}
      {isLiving ? <MovesReport report={report} acts={acts ?? null} /> : null}
    </>
  );
}

const Rows = ({ rows }: { rows: readonly Row[] }) => (
  <dl className="space-y-1 text-sm">
    {rows.map(({ name, value, isLack }) => <div key={name} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-400">{name}</dt><dd className={isLack ? "text-right text-amber-100" : "text-right tabular-nums text-slate-100"}>{value}</dd></div>)}
  </dl>
);

function SkeletonReport({ report }: { report: AnyReport }) {
  const parts = listSkeletonParts(report);
  if (!parts) return null;
  return (
    <FieldGroup title="Скелет" note={describeSkeleton(report)}>
      <Rows rows={parts.map(({ name, missing }) => ({ name, value: missing.length ? `немає: ${missing.join(", ")}` : "знайдено", isLack: missing.length > 0 }))} />
    </FieldGroup>
  );
}

function describeSkeleton({ rig, missing }: AnyReport): string {
  if (rig === "room") return "Скелет людський: модель рухатиметься рухами кімнати й триматиме зброю в кистях.";
  if (rig === null) return "Скелет не підходить: модель стоятиме статичною фігуркою.";
  return missing?.length === 0
    ? "Модель грає власні рухи, тож зброї в руках не буде. Щоб вона тримала зброю, виберіть «Рухи кімнати» в розмірі й напрямі."
    : "Це не людський скелет: модель грає лише власні рухи, а зброю не триматиме.";
}

function MovesReport({ report, acts }: { report: AnyReport; acts: ClipActs | null }) {
  if (report.rig === "room") return <FieldGroup title="Рухи на полі"><p className="text-sm text-slate-100">Стоїть, іде, бʼє, чаклує, дістає удар і падає рухами кімнати.</p></FieldGroup>;
  return (
    <FieldGroup title="Рухи на полі" note={report.rig === null ? "Модель стоятиме статичною фігуркою: рухи зʼявляться лише зі скелетом і рухами у файлі." : null}>
      <Rows rows={listFieldMoves(report, acts).map(({ name, clip, text }) => ({ name, value: text, isLack: clip === null }))} />
    </FieldGroup>
  );
}
