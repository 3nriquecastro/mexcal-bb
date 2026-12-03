-- Mexcal · categorías administrables y productos sin SKU
-- Ejecuta este archivo en el SQL Editor de Supabase después de 0001_init.sql.

-- ---------------------------------------------------------------------------
-- Categorías
-- ---------------------------------------------------------------------------

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  -- Los productos de una categoría de producción aparecen en la sección Producción.
  is_production boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists categories_name_key on public.categories (lower(name));

-- Pasa las categorías que ya usaban los productos a la nueva tabla.
insert into public.categories (name, is_production)
select distinct on (lower(trim(category))) trim(category), lower(trim(category)) = 'producción'
from public.products
where trim(coalesce(category, '')) <> ''
on conflict do nothing;

alter table public.products
  add column if not exists category_id uuid references public.categories (id) on delete restrict;

update public.products p
set category_id = c.id
from public.categories c
where p.category_id is null and lower(trim(p.category)) = lower(c.name);

create index if not exists products_category_idx on public.products (category_id);

-- La categoría ahora vive en category_id; el SKU deja de usarse.
alter table public.products drop column if exists category;
drop index if exists public.products_sku_key;
alter table public.products drop column if exists sku;

-- ---------------------------------------------------------------------------
-- Permisos: lectura para usuarios autenticados, escritura solo admin.
-- ---------------------------------------------------------------------------

grant select on public.categories to authenticated;
grant insert, update, delete on public.categories to authenticated;

alter table public.categories enable row level security;

drop policy if exists "authenticated read" on public.categories;
create policy "authenticated read" on public.categories
  for select to authenticated using (true);

drop policy if exists "admin write" on public.categories;
create policy "admin write" on public.categories
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
