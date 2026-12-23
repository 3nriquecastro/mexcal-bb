-- Mexcal · productos activos e inactivos (productos de temporada)
-- Ejecuta este archivo en el SQL Editor de Supabase después de 0005_etiquetas_solo_admin.sql.
-- Un producto inactivo sigue en el inventario y conserva su historial,
-- pero no cuenta en las alertas de stock bajo ni de agotados.
-- Solo el administrador puede cambiarlo (política "admin write" de products).

alter table public.products
  add column if not exists active boolean not null default true;
