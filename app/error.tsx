'use client'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="error-title">
        <h1 id="error-title" className="login-brand">
          Mexcal
        </h1>
        <p className="form-error" role="alert">
          Ocurrió un error al cargar la página. Inténtalo de nuevo; si continúa, revisa la configuración de Supabase.
        </p>
        <button className="primary-button login-submit" onClick={reset}>
          Reintentar
        </button>
      </section>
    </main>
  )
}
