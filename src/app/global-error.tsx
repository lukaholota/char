'use client'

import { lazy, Suspense, useEffect, type ComponentType } from 'react'
import './globals.css'
import { PlainErrorScreen } from '@/components/errors/PlainErrorScreen'
import { reportBoundaryError } from '@/lib/monitoring/report-error'

type ScreenProps = { seed?: string; onRetry: () => void }

// Next вантажить цю межу з кожною сторінкою: статичний імпорт повного екрана коштував 50 КБ скрізь.
const FullErrorScreen = lazy<ComponentType<ScreenProps>>(() =>
  import('@/components/errors/WildMagicErrorScreen').then(
    (module) => ({ default: module.WildMagicErrorScreen }),
    () => ({ default: PlainErrorScreen }),
  ),
)

// Ця межа підміняє кореневий layout разом із його стилями, тому globals.css імпортовано тут ще раз.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    reportBoundaryError(error)
  }, [error])

  return (
    <html lang="uk" className="h-full w-full dark">
      <body className="flex min-h-screen w-full items-center justify-center bg-slate-950 text-slate-200 antialiased">
        <Suspense fallback={<PlainErrorScreen onRetry={reset} />}>
          <FullErrorScreen seed={error.digest} onRetry={reset} />
        </Suspense>
      </body>
    </html>
  )
}
