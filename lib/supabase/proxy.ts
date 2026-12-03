import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { readSupabaseEnv } from './env'

/** Refresca la sesión de Supabase y protege las rutas privadas. */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })
  const env = readSupabaseEnv()
  // Sin configuración no se puede comprobar la sesión: la página mostrará el aviso.
  if (!env) return response
  const { url, anonKey } = env

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })

  // No pongas código entre createServerClient y getUser().
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl
  const redirectTo = (path: string) => {
    const target = request.nextUrl.clone()
    target.pathname = path
    target.search = ''
    const redirect = NextResponse.redirect(target)
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
    return redirect
  }

  if (!user && pathname.startsWith('/dashboard')) return redirectTo('/')
  if (user && pathname === '/') return redirectTo('/dashboard')

  return response
}
