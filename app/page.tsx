import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { readSupabaseEnv } from '@/lib/supabase/env'
import { SetupNotice } from './setup-notice'
import { LoginForm } from './login-form'

export default async function Home() {
  if (!readSupabaseEnv()) return <SetupNotice />

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (user) redirect('/dashboard')

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <h1 id="login-title" className="login-brand">
          Mexcal
        </h1>
        <LoginForm />
      </section>
    </main>
  )
}
