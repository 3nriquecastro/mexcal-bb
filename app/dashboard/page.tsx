import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { readSupabaseEnv } from '@/lib/supabase/env'
import { SetupNotice } from '../setup-notice'
import { InventoryApp } from '@/components/inventory/inventory-app'
import type { Role } from '@/components/inventory/types'

export default async function DashboardPage() {
  if (!readSupabaseEnv()) return <SetupNotice />

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/')

  const { data: profile } = await supabase.from('profiles').select('full_name, role').eq('id', user.id).maybeSingle()
  const email = user.email ?? ''
  const role: Role = profile?.role === 'admin' ? 'admin' : 'operador'
  const name = (profile?.full_name ?? '').trim() || email

  return <InventoryApp currentUser={{ email, name, role }} />
}
