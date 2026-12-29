"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

type Source = { author: string; license: string; source: string; title?: string; notice?: string };
const FOLDER = "/world3d/figures";
const LICENSES: Record<string, { name: string; page: string }> = {
  "CC0-1.0": { name: "CC0 1.0", page: "https://creativecommons.org/publicdomain/zero/1.0/" },
  "CC-BY-4.0": { name: "CC BY 4.0", page: "https://creativecommons.org/licenses/by/4.0/" },
};
const LINK = "inline-flex min-h-11 items-center underline underline-offset-4 hover:text-white";

/// CC BY і MIT вимагають видимого авторства. Список веде маніфест фігур, тут його лише показано.
export function ModelAuthors() {
  const [sources, setSources] = useState<readonly Source[] | "loading" | "failed" | null>(null);
  const load = async () => {
    setSources("loading");
    try {
      const answer = await fetch(`${FOLDER}/manifest.json`);
      if (!answer.ok) throw new Error(`${answer.status}`);
      setSources(((await answer.json()) as { sources: Source[] }).sources);
    } catch {
      setSources("failed");
    }
  };
  return (
    <details onToggle={(event) => { if (event.currentTarget.open && !sources) void load(); }} className="border-t border-white/10 text-sm text-slate-300">
      <summary className="flex min-h-11 cursor-pointer items-center">Автори моделей</summary>
      {sources === "failed" ? (
        <div role="alert" className="space-y-2"><p>Список авторів не завантажився.</p><Button type="button" variant="outline" onClick={() => void load()} className="h-11 gap-2"><RotateCcw className="h-4 w-4" aria-hidden />Спробувати ще раз</Button></div>
      ) : Array.isArray(sources) ? (
        <>
          <p className="text-slate-400">Героїв зроблено з цих робіт. Ми змінили їх для сайту.</p>
          <ul className="divide-y divide-white/10">{sources.map((source) => <SourceRow key={source.source} {...source} />)}</ul>
        </>
      ) : <p role="status">Завантажуємо список…</p>}
    </details>
  );
}

function SourceRow({ author, license, source, title, notice }: Source) {
  const { name, page } = LICENSES[license] ?? { name: license, page: null };
  const licensePage = notice ? `${FOLDER}/${notice}` : page;
  return (
    <li className="flex items-center justify-between gap-3 py-1">
      <div className="min-w-0"><a href={source} target="_blank" rel="noreferrer" className={`${LINK} max-w-full [overflow-wrap:anywhere]`}>{title ?? new URL(source).hostname}</a><p className="text-slate-400">{author}</p></div>
      {licensePage ? <a href={licensePage} target="_blank" rel="noreferrer" className={`${LINK} shrink-0`}>{name}</a> : <span className="shrink-0">{name}</span>}
    </li>
  );
}
