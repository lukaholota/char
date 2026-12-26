const ACTION_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-white/20 px-4 text-sm text-slate-100 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-arcane-300";

// Без власних імпортів: Next вантажить global-error з кожною сторінкою, а цей екран мусить жити й тоді, коли решта файлів не доїхала.
export function PlainErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <section aria-labelledby="plain-error-title" className="mx-auto flex w-full max-w-md flex-col items-center gap-4 px-4 py-8 text-center">
      <h1 id="plain-error-title" className="text-2xl text-slate-100">
        Сторінка не відкрилася
      </h1>
      <p className="text-base leading-relaxed text-slate-300">Спробуйте ще раз. Якщо не допоможе, поверніться на головну.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={onRetry} className={ACTION_CLASS}>
          Спробувати ще раз
        </button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- впав увесь застосунок, потрібне справжнє перезавантаження */}
        <a href="/" className={ACTION_CLASS}>
          Повернутися на головну
        </a>
      </div>
    </section>
  );
}
