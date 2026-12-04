import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { readSupabaseEnv } from '@/lib/supabase/env'
import { SetupNotice } from './setup-notice'
import { LoginForm } from './login-form'

const LOGIN_TITLES = ['Neza no es Ciudad de México', '¡Ánimo! Ya me animé...']

export default async function Home() {
  if (!readSupabaseEnv()) return <SetupNotice />

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (user) redirect('/dashboard')

  // La página se genera en cada visita (depende de la sesión), así que el título cambia cada vez.
  const title = LOGIN_TITLES[Math.floor(Math.random() * LOGIN_TITLES.length)]

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div>
          <p className="login-kicker">Mexcal</p>
          <h1 id="login-title" className="login-title">
            {title}
          </h1>
        </div>
        <LoginForm />
      </section>
    </main>
  )
}
