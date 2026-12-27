-- Mexcal · las etiquetas pasan a ser empleados
-- Ejecuta este archivo en el SQL Editor de Supabase después de 0007_empleados_pin.sql.
--
-- Las etiquetas (@alan, @celeste…) eran los nombres de los empleados. Ahora hay un solo concepto:
--   · Cada etiqueta se convierte en un empleado ("@alan" → "Alan"), todavía sin PIN.
--   · Un empleado sin PIN no puede firmar: el administrador ve un aviso para asignárselo.
--   · Los movimientos y lotes anteriores quedan ligados a su empleado según su etiqueta.
--   · No se borra nada: la tabla de etiquetas y la columna "tags" se conservan como respaldo.
--   · Un colaborador debe firmar con su PIN en cuanto haya algún empleado activo,
--     así que asigna los PIN en Configuración → Empleados justo después de correr este archivo.

-- El PIN puede faltar mientras el administrador lo asigna.
alter table public.employees alter column pin_hash drop not null;

-- Si tiene PIN o no, visible para la app sin exponer el PIN.
alter table public.employees
  add column if not exists has_pin boolean generated always as (pin_hash is not null) stored;
grant select (has_pin) on public.employees to authenticated;

-- ---------------------------------------------------------------------------
-- Etiquetas → empleados (también las que ya se borraron pero siguen en el historial)
-- ---------------------------------------------------------------------------

create or replace function public.tag_to_name(p_tag text)
returns text
language sql
immutable
as $$
  select nullif(initcap(trim(regexp_replace(regexp_replace(coalesce(p_tag, ''), '^@+', ''), '[-_]+', ' ', 'g'))), '');
$$;

insert into public.employees (name, pin_hash)
select distinct on (lower(name)) name, null
from (
  select public.tag_to_name(name) as name from public.tags
  union all
  select public.tag_to_name(unnest(tags)) from public.movements
  union all
  select public.tag_to_name(unnest(tags)) from public.production_batches
) source
where name is not null
  and not exists (select 1 from public.employees e where lower(e.name) = lower(source.name))
order by lower(name), name;

-- El historial anterior queda a nombre de su empleado (la primera etiqueta que coincida).
update public.movements m
set (employee_id, employee_name) = (
  select e.id, e.name
  from unnest(m.tags) with ordinality t(tag, ord)
  join public.employees e on lower(e.name) = lower(public.tag_to_name(t.tag))
  order by t.ord
  limit 1
)
where m.employee_id is null
  and exists (select 1 from unnest(m.tags) t(tag) join public.employees e on lower(e.name) = lower(public.tag_to_name(t.tag)));

update public.production_batches b
set (employee_id, employee_name) = (
  select e.id, e.name
  from unnest(b.tags) with ordinality t(tag, ord)
  join public.employees e on lower(e.name) = lower(public.tag_to_name(t.tag))
  order by t.ord
  limit 1
)
where b.employee_id is null
  and exists (select 1 from unnest(b.tags) t(tag) join public.employees e on lower(e.name) = lower(public.tag_to_name(t.tag)));

-- ---------------------------------------------------------------------------
-- Verificación: un empleado sin PIN no puede firmar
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

  if v_employee.pin_hash is null then
    return jsonb_build_object('error', format('%s aún no tiene PIN. Pide al administrador que se lo asigne.', v_employee.name));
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

revoke execute on function public.verify_employee_pin(uuid, text) from public, anon;
grant execute on function public.verify_employee_pin(uuid, text) to authenticated;
