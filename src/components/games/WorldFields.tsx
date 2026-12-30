"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { findPreviewUrl } from "@/rules/world3d/preview-url";
import { WORLD_TEMPLATES, WORLD_TEMPLATE_NAMES, type WorldTemplate } from "@/rules/world3d/template-names";
import { hasDemoCast, type DemoTemplate } from "@/rules/world3d/templates/demo-cast";

export type WorldChoice = { kind: "world"; template: WorldTemplate; isPopulated: boolean; isFighting: boolean };

const WORLD_TEMPLATE_HINTS: Record<WorldTemplate, string> = {
  mill: "Двір, зали, галерея, підвал і вежа: і битися, і говорити",
  salt: "Печерні зали, озеро, прірва з мостом і верхній ярус",
  dragon: "Сходи на вершину, лігво з лавою всередині гори й скарбниця під ним",
  bridge: "Камʼяний міст, річка й укриття для засідки",
  cathedral: "Нава з колонами, галерея стрільців і цвинтар",
  druid: "Хатинки на великому дубі, ставок і коло каменів",
  empty: "Рівна галявина, де ви все збудуєте самі",
};

const DEMO_CAST_HINTS: Record<DemoTemplate, string> = {
  mill: "Кілька десятків істот із 3D-моделями, союзники й вороги. Зайвих можна прибрати.",
  salt: "Кілька десятків істот із 3D-моделями, союзники й вороги. Зайвих можна прибрати.",
  dragon: "Загін героїв, кобольди біля входу, дракончик у лігві й скелети в скарбниці.",
  bridge: "Загін героїв на дорозі й розбійники в засідці за мостом.",
  cathedral: "Загін героїв біля брами, нежить у наві й на цвинтарі, ватажок біля вівтаря.",
  druid: "Загін героїв на стежці, мешканці біля дуба й гобліни, що на них сунуть.",
};

/// Без прокрутки перемикачі демо лишаються під краєм вікна, і їх не знаходять.
const revealWorldFields = (fields: HTMLElement | null) => fields?.scrollIntoView?.({ block: "start" });

export function WorldFields({ choice, isFightRunning, onChange, onClear }: { choice: WorldChoice; isFightRunning: boolean; onChange: (choice: WorldChoice) => void; onClear: () => void }) {
  const { template, isPopulated, isFighting } = choice;
  return (
    <fieldset ref={revealWorldFields} className="space-y-2 rounded-lg border border-arcane-300/40 bg-arcane-500/10 p-3">
      <legend className="sr-only">З чого почати 3D-світ</legend>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-slate-300">З чого почати. Готову мапу можна перебудувати.</p>
        <Button type="button" variant="ghost" onClick={onClear} aria-label="Прибрати 3D-світ" title="Прибрати 3D-світ" className="h-11 w-11 shrink-0 p-0 text-slate-300">
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {WORLD_TEMPLATES.map((name) => <TemplateCard key={name} template={name} isChosen={template === name} onChoose={() => onChange({ ...choice, template: name })} />)}
      </div>
      {hasDemoCast(template) ? (
        <>
          <WorldOption id="scene-world-populated" title="Населити істотами" hint={DEMO_CAST_HINTS[template]} isOn={isPopulated} onChange={(isOn) => onChange({ ...choice, isPopulated: isOn })} />
          <WorldOption id="scene-world-fighting" title="Одразу в бою" hint={isFightRunning ? "У кампанії вже триває бій, тож нова сцена буде без нього. Щоб почати тут, спершу завершіть той." : "Ініціативу кинуто, ходи вже йдуть."} isOn={isPopulated && isFighting && !isFightRunning} disabled={!isPopulated || isFightRunning} onChange={(isOn) => onChange({ ...choice, isFighting: isOn })} />
        </>
      ) : null}
    </fieldset>
  );
}

function TemplateCard({ template, isChosen, onChoose }: { template: WorldTemplate; isChosen: boolean; onChoose: () => void }) {
  return (
    <button type="button" aria-pressed={isChosen} onClick={onChoose} className={cn("flex flex-col overflow-hidden rounded-lg border border-white/10 bg-slate-950/60 text-left hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300", isChosen && "border-amber-300 bg-amber-300/10 hover:border-amber-300")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- превʼю вже стиснуте до webp у потрібному розмірі */}
      <img src={findPreviewUrl("map", template)} alt="" decoding="async" width={480} height={320} className="aspect-[3/2] w-full bg-white/5 object-cover" />
      <span className="grid gap-0.5 p-2">
        <span className="text-sm font-semibold text-slate-100">{WORLD_TEMPLATE_NAMES[template]}</span>
        <span className="text-xs text-slate-300">{WORLD_TEMPLATE_HINTS[template]}</span>
      </span>
    </button>
  );
}

function WorldOption({ id, title, hint, isOn, disabled, onChange }: { id: string; title: string; hint: string; isOn: boolean; disabled?: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox id={id} checked={isOn} disabled={disabled} onCheckedChange={(value) => onChange(value === true)} className="mt-0.5 h-5 w-5" aria-describedby={`${id}-hint`} />
      <label htmlFor={id} className="grid gap-0.5 text-sm text-slate-200">
        {title}
        <span id={`${id}-hint`} className="text-slate-400">{hint}</span>
      </label>
    </div>
  );
}
