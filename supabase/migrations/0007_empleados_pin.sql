-- Mexcal · empleados con PIN de 4 dígitos
-- Ejecuta este archivo en el SQL Editor de Supabase después de 0006_productos_activos.sql.
--
-- El administrador da de alta a cada empleado con un PIN en Configuración.
-- Al registrar un movimiento o un lote, el empleado elige su nombre y escribe su PIN:
-- el registro queda a su nombre y nadie más puede firmarlo.
--   · El PIN se guarda cifrado (bcrypt) y no se puede leer desde la app, ni siquiera el administrador.
--   · Tras 5 PIN incorrectos, ese empleado queda bloqueado 5 minutos.
--   · Al acertar el PIN se entrega un pase de 10 minutos que solo sirve para ese empleado.
--   · Si hay empleados activos, el colaborador no puede registrar sin PIN. Para el administrador es opcional.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  pin_hash text not null,
  active boolean not null default true,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists employees_name_key on public.employees (lower(name));

-- Pases temporales que se obtienen al acertar el PIN. Solo los usan las funciones de abajo.
create table if not exists public.employee_passes (
  token uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  created_by uuid not null default auth.uid(),
  expires_at timestamptz not null default now() + interval '10 minutes'
);

alter table public.movements
  add column if not exists employee_id uuid references public.employees (id) on delete set null,
  add column if not exists employee_name text;

alter table public.production_batches
  add column if not exists employee_id uuid references public.employees (id) on delete set null,
  add column if not exists employee_name text;

-- ---------------------------------------------------------------------------
-- Permisos: la app solo ve id, nombre y si está activo. Nunca el PIN.
-- ---------------------------------------------------------------------------

alter table public.employees enable row level security;
alter table public.employee_passes enable row level security;

revoke all on public.employees from anon, authenticated;
revoke all on public.employee_passes from anon, authenticated;
grant select (id, name, active, created_at) on public.employees to authenticated;
grant delete on public.employees to authenticated;

drop policy if exists "authenticated read" on public.employees;
create policy "authenticated read" on public.employees
  for select to authenticated using (true);

drop policy if exists "admin delete" on public.employees;
create policy "admin delete" on public.employees
  for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Alta y edición (solo administrador). Si p_pin viene vacío al editar, se conserva el actual.
-- ---------------------------------------------------------------------------

create or replace function public.save_employee(p_id uuid, p_name text, p_pin text default null, p_active boolean default true)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid;
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_pin text := nullif(trim(coalesce(p_pin, '')), '');
begin
  if not public.is_admin() then
    raise exception 'Tu usuario no tiene permiso para esta acción.' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception 'Escribe el nombre del empleado.';
  end if;
  if v_pin is not null and v_pin !~ '^[0-9]{4}$' then
    raise exception 'El PIN debe tener exactamente 4 números.';
  end if;

  if p_id is null then
    if v_pin is null then
      raise exception 'Asigna un PIN de 4 números.';
    end if;
    insert into public.employees (name, pin_hash, active)
    values (v_name, crypt(v_pin, gen_salt('bf')), coalesce(p_active, true))
    returning id into v_id;
  else
    update public.employees
    set name = v_name,
        active = coalesce(p_active, active),
        pin_hash = case when v_pin is null then pin_hash else crypt(v_pin, gen_salt('bf')) end,
        failed_attempts = case when v_pin is null then failed_attempts else 0 end,
        locked_until = case when v_pin is null then locked_until else null end
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'El empleado no existe.';
    end if;
    -- Al cambiar el PIN o desactivarlo, los pases anteriores dejan de valer.
    if v_pin is not null or p_active is false then
      delete from public.employee_passes where employee_id = v_id;
    end if;
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Verificación del PIN. Devuelve {"token": ...} o {"error": ...} sin lanzar
-- excepción, para que el contador de intentos fallidos sí se guarde.
-- ---------------------------------------------------------------------------

create or replace function public.verify_employee_pin(p_employee_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_employee public.employees;
  v_token uuid;
  v_left integer;
begin
  if auth.uid() is null then
    return jsonb_build_object('error', 'Tu sesión expiró. Vuelve a iniciar sesión.');
  end if;

  select * into v_employee from public.employees where id = p_employee_id and active for update;
  if not found then
    return jsonb_build_object('error', 'Ese empleado no existe o está desactivado.');
  end if;

  if v_employee.locked_until is not null and v_employee.locked_until > now() then
    return jsonb_build_object('error', format('Demasiados intentos. Espera %s min o pide al administrador que cambie el PIN.', ceil(extract(epoch from v_employee.locked_until - now()) / 60)));
  end if;

  if coalesce(p_pin, '') !~ '^[0-9]{4}$' or crypt(p_pin, v_employee.pin_hash) <> v_employee.pin_hash then
    v_left := 4 - v_employee.failed_attempts;
    if v_left <= 0 then
      update public.employees set failed_attempts = 0, locked_until = now() + interval '5 minutes' where id = v_employee.id;
      return jsonb_build_object('error', 'PIN incorrecto. Empleado bloqueado 5 minutos.');
    end if;
    update public.employees set failed_attempts = failed_attempts + 1 where id = v_employee.id;
    return jsonb_build_object('error', case when v_left = 1 then 'PIN incorrecto. Te queda 1 intento.' else format('PIN incorrecto. Te quedan %s intentos.', v_left) end);
  end if;

  update public.employees set failed_attempts = 0, locked_until = null where id = v_employee.id;
  delete from public.employee_passes where expires_at < now();
  insert into public.employee_passes (employee_id) values (v_employee.id) returning token into v_token;
  return jsonb_build_object('token', v_token, 'name', v_employee.name);
end;
$$;

-- Devuelve el empleado de un pase vigente, o exige uno si el colaborador debe firmar.
create or replace function public.employee_from_pass(p_token uuid)
returns public.employees
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee public.employees;
begin
  if p_token is not null then
    select e.* into v_employee
    from public.employee_passes p
    join public.employees e on e.id = p.employee_id and e.active
    where p.token = p_token and p.created_by = auth.uid() and p.expires_at > now();
    if not found then
      raise exception 'Tu PIN expiró. Vuelve a elegir tu nombre y escribir tu PIN.';
    end if;
    return v_employee;
  end if;
  if not public.is_admin() and exists (select 1 from public.employees where active) then
    raise exception 'Elige tu nombre y escribe tu PIN para registrar.';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Registrar movimiento: igual que antes, más el empleado que firma.
-- ---------------------------------------------------------------------------

drop function if exists public.register_movement(uuid, text, integer, text, text[]);

create or replace function public.register_movement(
  p_product_id uuid,
  p_type text,
  p_quantity integer,
  p_comment text default null,
  p_tags text[] default '{}',
  p_employee_token uuid default null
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
  v_employee public.employees;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'No autenticado' using errcode = '28000';
  end if;

  v_employee := public.employee_from_pass(p_employee_token);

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

  insert into public.movements (product_id, store_id, type, quantity, comment, tags, created_by, created_by_email, employee_id, employee_name)
  values (
    p_product_id,
    v_product.store_id,
    p_type,
    p_quantity,
    nullif(trim(coalesce(p_comment, '')), ''),
    coalesce(p_tags, '{}'),
    auth.uid(),
    auth.jwt() ->> 'email',
    v_employee.id,
    v_employee.name
  )
  returning * into v_movement;

  return v_movement;
end;
$$;

-- ---------------------------------------------------------------------------
-- Registrar lote de producción: ahora solo con esta función, para exigir el PIN.
-- ---------------------------------------------------------------------------

create or replace function public.register_batch(
  p_product_id uuid,
  p_quantity integer,
  p_container text,
  p_prepared_on date,
  p_consume_by date,
  p_tags text[] default '{}',
  p_employee_token uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee public.employees;
  v_id uuid;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'No autenticado' using errcode = '28000';
  end if;

  v_employee := public.employee_from_pass(p_employee_token);

  insert into public.production_batches (product_id, quantity, container, prepared_on, consume_by, tags, created_by, created_by_email, employee_id, employee_name)
  values (p_product_id, p_quantity, p_container, p_prepared_on, p_consume_by, coalesce(p_tags, '{}'), auth.uid(), auth.jwt() ->> 'email', v_employee.id, v_employee.name)
  returning id into v_id;
  return v_id;
end;
$$;

-- Los lotes ya no se insertan directo desde la app.
drop policy if exists "authenticated insert" on public.production_batches;
revoke insert on public.production_batches from authenticated;

-- ---------------------------------------------------------------------------
-- Quién puede llamar a cada función
-- ---------------------------------------------------------------------------

revoke execute on function public.save_employee(uuid, text, text, boolean) from public, anon;
revoke execute on function public.verify_employee_pin(uuid, text) from public, anon;
revoke execute on function public.employee_from_pass(uuid) from public, anon, authenticated;
revoke execute on function public.register_movement(uuid, text, integer, text, text[], uuid) from public, anon;
revoke execute on function public.register_batch(uuid, integer, text, date, date, text[], uuid) from public, anon;

grant execute on function public.save_employee(uuid, text, text, boolean) to authenticated;
grant execute on function public.verify_employee_pin(uuid, text) to authenticated;
grant execute on function public.register_movement(uuid, text, integer, text, text[], uuid) to authenticated;
grant execute on function public.register_batch(uuid, integer, text, date, date, text[], uuid) to authenticated;
