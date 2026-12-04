-- Mexcal · etiquetas para trazabilidad
-- Ejecuta este archivo en el SQL Editor de Supabase después de 0003_produccion.sql.

-- Cualquier usuario puede crear etiquetas desde los formularios.
-- Editar y borrar etiquetas sigue siendo solo del administrador.
drop policy if exists "authenticated insert" on public.tags;
create policy "authenticated insert" on public.tags
  for insert to authenticated with check (true);

-- Los lotes de producción también llevan etiquetas.
alter table public.production_batches
  add column if not exists tags text[] not null default '{}';

create index if not exists production_batches_tags_idx on public.production_batches using gin (tags);
create index if not exists movements_tags_idx on public.movements using gin (tags);
