-- Mexcal · solo el administrador crea etiquetas
-- Ejecuta este archivo en el SQL Editor de Supabase después de 0004_etiquetas.sql.
-- Los colaboradores eligen entre las etiquetas existentes; la política
-- "admin write" de 0001 sigue permitiendo al administrador crearlas.

drop policy if exists "authenticated insert" on public.tags;
