export type SupabaseEnv = { url: string; anonKey: string }

/** Devuelve la configuración de Supabase o null si falta alguna variable. */
export function readSupabaseEnv(): SupabaseEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  // Supabase llama a esta clave "publishable key" (antes "anon key"); se aceptan ambos nombres.
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim()
  if (!url || !anonKey || !/^https?:\/\/[^\s/]+/.test(url)) return null
  return { url, anonKey }
}

export function getSupabaseEnv(): SupabaseEnv {
  const env = readSupabaseEnv()
  if (!env) {
    throw new Error(
      'Faltan NEXT_PUBLIC_SUPABASE_URL y/o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Configúralas en .env.local o en las variables de entorno del hosting.',
    )
  }
  return env
}
