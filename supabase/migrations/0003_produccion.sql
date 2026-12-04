-- Mexcal · registro de producción por lotes
-- Ejecuta este archivo en el SQL Editor de Supabase después de 0002_categorias.sql.

create table if not exists public.production_batches (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  container text not null check (container in ('bac', 'medio_bac', 'cubeta')),
  prepared_on date not null,
  consume_by date not null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_by_email text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now(),
  constraint production_dates_check check (consume_by >= prepared_on)
);
create index if not exists production_batches_prepared_idx on public.production_batches (prepared_on desc);
create index if not exists production_batches_store_idx on public.production_batches (store_id);

-- La sucursal del lote siempre es la del producto.
create or replace function public.set_batch_store()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  select store_id into new.store_id from public.products where id = new.product_id;
  if new.store_id is null then
    raise exception 'El producto no existe';
  end if;
  return new;
end;
$$;

drop trigger if exists production_batches_set_store on public.production_batches;
create trigger production_batches_set_store
  before insert or update of product_id on public.production_batches
  for each row execute function public.set_batch_store();

-- Permisos: todos los usuarios registran producción; solo el admin borra.
grant select, insert on public.production_batches to authenticated;
grant delete on public.production_batches to authenticated;

alter table public.production_batches enable row level security;

drop policy if exists "authenticated read" on public.production_batches;
create policy "authenticated read" on public.production_batches
  for select to authenticated using (true);

drop policy if exists "authenticated insert" on public.production_batches;
create policy "authenticated insert" on public.production_batches
  for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "admin delete" on public.production_batches;
create policy "admin delete" on public.production_batches
  for delete to authenticated using (public.is_admin());
