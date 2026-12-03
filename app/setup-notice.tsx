/** Se muestra cuando faltan las variables de entorno de Supabase. */
export function SetupNotice() {
  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="setup-title">
        <h1 id="setup-title" className="login-brand">
          Mexcal
        </h1>
        <div className="form-error" role="alert">
          <p style={{ margin: 0 }}>
            Falta configurar la conexión con Supabase. Añade las variables <code>NEXT_PUBLIC_SUPABASE_URL</code> y{' '}
            <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> y vuelve a desplegar.
          </p>
        </div>
      </section>
    </main>
  )
}
