-- Mexcal · esquema inicial de inventario
-- Ejecuta este archivo en el SQL Editor de Supabase (o con `supabase db push`).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Perfiles y roles
--   admin    → gestiona productos, sucursales y etiquetas, y registra movimientos.
--   operador → solo registra entradas y salidas de stock.
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'operador' check (role in ('admin', 'operador')),
  created_at timestamptz not null default now()
);

-- Crea el perfil automáticamente al dar de alta un usuario en Supabase Auth.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Perfiles para usuarios que ya existían antes de esta migración.
insert into public.profiles (id, email, full_name)
select id, email, coalesce(raw_user_meta_data ->> 'full_name', '') from auth.users
on conflict (id) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists stores_name_key on public.stores (lower(name));

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  sku text not null check (length(trim(sku)) > 0),
  category text not null,
  stock integer not null default 0 check (stock >= 0),
  min_stock integer not null default 0 check (min_stock >= 0),
  unit_price numeric(12, 2) not null default 0 check (unit_price >= 0),
  store_id uuid not null references public.stores (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists products_sku_key on public.products (lower(sku));
create index if not exists products_store_idx on public.products (store_id);

create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name ~ '^@[^\s@]+$'),
  created_at timestamptz not null default now()
);
create unique index if not exists tags_name_key on public.tags (lower(name));

create table if not exists public.movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete restrict,
  type text not null check (type in ('entrada', 'salida', 'produccion', 'ajuste')),
  quantity integer not null check (quantity > 0),
  comment text,
  tags text[] not null default '{}',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_by_email text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
create index if not exists movements_created_at_idx on public.movements (created_at desc);
create index if not exists movements_store_idx on public.movements (store_id);

-- ---------------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Registrar movimiento de forma atómica (bloquea la fila del producto,
-- valida existencias, actualiza stock e inserta el movimiento).
-- ---------------------------------------------------------------------------

create or replace function public.register_movement(
  p_product_id uuid,
  p_type text,
  p_quantity integer,
  p_comment text default null,
  p_tags text[] default '{}'
)
returns public.movements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.products;
  v_delta integer;
  v_movement public.movements;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'No autenticado' using errcode = '28000';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad debe ser un entero positivo';
  end if;

  if p_type not in ('entrada', 'salida', 'produccion', 'ajuste') then
    raise exception 'Tipo de movimiento no válido';
  end if;

  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'El producto no existe';
  end if;

  v_delta := case when p_type in ('entrada', 'produccion') then p_quantity else -p_quantity end;

  if v_product.stock + v_delta < 0 then
    raise exception 'La cantidad supera las existencias disponibles (%)', v_product.stock;
  end if;

  update public.products set stock = stock + v_delta where id = p_product_id;

  insert into public.movements (product_id, store_id, type, quantity, comment, tags, created_by, created_by_email)
  values (
    p_product_id,
    v_product.store_id,
    p_type,
    p_quantity,
    nullif(trim(coalesce(p_comment, '')), ''),
    coalesce(p_tags, '{}'),
    auth.uid(),
    auth.jwt() ->> 'email'
  )
  returning * into v_movement;

  return v_movement;
end;
$$;

revoke execute on function public.register_movement(uuid, text, integer, text, text[]) from public, anon;
grant execute on function public.register_movement(uuid, text, integer, text, text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Permisos de la API. Los proyectos nuevos de Supabase no exponen
-- automáticamente las tablas creadas por SQL, así que se conceden aquí.
-- RLS (abajo) decide después qué filas puede ver o cambiar cada rol.
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;
grant select on public.profiles, public.stores, public.products, public.tags, public.movements to authenticated;
grant insert, update, delete on public.stores, public.products, public.tags to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
--   Lectura: cualquier usuario autenticado con perfil.
--   Escritura de catálogo: solo admin.
--   Movimientos: solo a través de register_movement (admin y operador).
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.tags enable row level security;
alter table public.movements enable row level security;

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());

do $$
declare
  t text;
begin
  foreach t in array array['stores', 'products', 'tags'] loop
    execute format('drop policy if exists "authenticated read" on public.%I', t);
    execute format('create policy "authenticated read" on public.%I for select to authenticated using (true)', t);
    execute format('drop policy if exists "admin write" on public.%I', t);
    execute format(
      'create policy "admin write" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t
    );
  end loop;
end;
$$;

-- Historial de movimientos: solo lectura desde la API (se crean con register_movement).
drop policy if exists "authenticated read movements" on public.movements;
create policy "authenticated read movements" on public.movements
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Después de crear los dos usuarios en Authentication → Users, asigna el rol
-- de administrador (el otro queda como 'operador' por defecto):
--
--   update public.profiles set role = 'admin' where email = 'admin@tu-dominio.com';
-- ---------------------------------------------------------------------------
