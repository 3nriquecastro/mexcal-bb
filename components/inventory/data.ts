import type { SupabaseClient } from '@supabase/supabase-js'
import type { Category, Container, Employee, InventoryData, Movement, MovementType, Product, ProductionBatch, Store } from './types'

const MOVEMENTS_LIMIT = 1000

type Raw = { data: unknown; error: { message: string } | null }

function check<T>(result: Raw): T {
  if (result.error) throw new Error(translateError(result.error.message))
  return result.data as T
}

export function translateError(message: string) {
  if (/duplicate key value/i.test(message)) {
    if (/categories/i.test(message)) return 'Ya existe una categoría con ese nombre.'
    if (/stores/i.test(message)) return 'Ya existe una sucursal con ese nombre.'
    return 'Ese registro ya existe.'
  }
  if (/violates foreign key constraint/i.test(message)) {
    if (/stores/i.test(message) || /store_id/i.test(message)) return 'No se puede eliminar una sucursal que tiene productos o movimientos. Reasígnalos primero.'
    if (/categor/i.test(message)) return 'No se puede eliminar una categoría que tiene productos. Cámbialos de categoría primero.'
    return 'El registro está en uso y no se puede eliminar.'
  }
  if (/production_dates_check/i.test(message)) return 'La fecha de consumo no puede ser anterior a la de preparación.'
  if (/column .*active.* does not exist|could not find the 'active' column/i.test(message)) return 'Falta ejecutar la migración 0006_productos_activos.sql en Supabase.'
  if (/verify_employee_pin|register_batch|save_employee|employee_passes|relation .*employees/i.test(message) && /could not find|does not exist/i.test(message))
    return 'Falta ejecutar la migración 0007_empleados_pin.sql en Supabase.'
  if (/employees_name_key/i.test(message)) return 'Ya existe un empleado con ese nombre.'
  if (/row-level security|permission denied/i.test(message)) return 'Tu usuario no tiene permiso para esta acción.'
  if (/JWT|not authenticated|No autenticado/i.test(message)) return 'Tu sesión expiró. Vuelve a iniciar sesión.'
  return message
}

const PRODUCT_COLUMNS = 'id, name, category_id, stock, min_stock, unit_price, store_id'

/** Si aún no se ejecuta la migración 0006, carga los productos sin la columna "active" (todos activos). */
/** Pide también columnas nuevas; si la migración que las crea aún no se ejecutó, carga sin ellas. */
async function withFallback(query: (columns: string) => PromiseLike<Raw>, base: string, extra: string): Promise<Raw> {
  const result = await query(`${base}, ${extra}`)
  if (result.error && new RegExp(extra, 'i').test(result.error.message)) return query(base)
  return result
}

async function loadProducts(supabase: SupabaseClient) {
  const result = await supabase.from('products').select(`${PRODUCT_COLUMNS}, active`).order('name')
  if (result.error && /active/i.test(result.error.message)) return supabase.from('products').select(PRODUCT_COLUMNS).order('name')
  return result
}

export async function loadInventory(supabase: SupabaseClient): Promise<InventoryData> {
  const [stores, products, movements, categories, batches, employees] = await Promise.all([
    supabase.from('stores').select('id, name').order('name'),
    loadProducts(supabase),
    withFallback((columns) =>
      supabase.from('movements').select(columns).order('created_at', { ascending: false }).limit(MOVEMENTS_LIMIT),
      'id, product_id, store_id, type, quantity, comment, tags, created_by_email, created_at', 'employee_name'),
    supabase.from('categories').select('id, name, is_production').order('name'),
    withFallback((columns) =>
      supabase.from('production_batches').select(columns).order('prepared_on', { ascending: false }).order('created_at', { ascending: false }).limit(MOVEMENTS_LIMIT),
      'id, product_id, store_id, quantity, container, prepared_on, consume_by, tags, created_by_email, created_at', 'employee_name'),
    withFallback((columns) => supabase.from('employees').select(columns).order('name'), 'id, name, active', 'has_pin'),
  ])
  return {
    stores: check<Store[]>(stores),
    products: check<(Omit<Product, 'active'> & { active?: boolean })[]>(products).map((product) => ({ ...product, unit_price: Number(product.unit_price), active: product.active !== false })),
    movements: check<Movement[]>(movements),
    categories: check<Category[]>(categories),
    batches: check<ProductionBatch[]>(batches),
    // Antes de la migración 0007 la tabla no existe: sin empleados no se pide PIN.
    employees: employees.error ? [] : ((employees.data ?? []) as (Omit<Employee, 'has_pin'> & { has_pin?: boolean })[]).map((item) => ({ ...item, has_pin: item.has_pin !== false })),
  }
}

type Table = 'stores' | 'products' | 'categories' | 'production_batches' | 'employees'

export async function upsertRow(supabase: SupabaseClient, table: Table, values: Record<string, unknown>, id?: string | null) {
  const query = id ? supabase.from(table).update(values).eq('id', id) : supabase.from(table).insert(values)
  check(await query)
}

/** Inserta un registro y devuelve su id. */
export async function insertRow(supabase: SupabaseClient, table: Table, values: Record<string, unknown>): Promise<string> {
  return check<{ id: string }>(await supabase.from(table).insert(values).select('id').single()).id
}

/** Devuelve la categoría con ese nombre (sin distinguir mayúsculas) o la crea. */
export async function findOrCreateCategory(supabase: SupabaseClient, name: string, isProduction: boolean): Promise<string> {
  const existing = check<{ id: string; name: string }[]>(await supabase.from('categories').select('id, name'))
  const match = existing.find((item) => item.name.trim().toLowerCase() === name.toLowerCase())
  return match ? match.id : insertRow(supabase, 'categories', { name, is_production: isProduction })
}

export async function deleteRow(supabase: SupabaseClient, table: Table, id: string) {
  check(await supabase.from(table).delete().eq('id', id))
}

export async function registerMovement(
  supabase: SupabaseClient,
  input: { productId: string; type: MovementType; quantity: number; comment: string; tags: string[]; employeeToken?: string | null },
) {
  check(
    await supabase.rpc('register_movement', {
      p_product_id: input.productId,
      p_type: input.type,
      p_quantity: input.quantity,
      p_comment: input.comment,
      p_tags: input.tags,
      // Solo se envía con PIN, para seguir funcionando antes de la migración 0007.
      ...(input.employeeToken ? { p_employee_token: input.employeeToken } : {}),
    }),
  )
}

/** Comprueba el PIN en el servidor. Devuelve un pase temporal para firmar el registro. */
export async function verifyEmployeePin(supabase: SupabaseClient, employeeId: string, pin: string): Promise<string> {
  const result = check<{ token?: string; error?: string }>(await supabase.rpc('verify_employee_pin', { p_employee_id: employeeId, p_pin: pin }))
  if (!result?.token) throw new Error(result?.error ?? 'No se pudo comprobar el PIN.')
  return result.token
}

/** Alta o edición de empleado (solo administrador). Sin PIN al editar, se conserva el actual. */
export async function saveEmployee(supabase: SupabaseClient, input: { id: string | null; name: string; pin: string; active: boolean }): Promise<string> {
  return check<string>(await supabase.rpc('save_employee', { p_id: input.id, p_name: input.name, p_pin: input.pin || null, p_active: input.active }))
}

export async function registerBatch(
  supabase: SupabaseClient,
  input: { productId: string; quantity: number; container: Container; preparedOn: string; consumeBy: string; tags: string[]; employeeToken?: string | null },
) {
  const result = await supabase.rpc('register_batch', {
    p_product_id: input.productId,
    p_quantity: input.quantity,
    p_container: input.container,
    p_prepared_on: input.preparedOn,
    p_consume_by: input.consumeBy,
    p_tags: input.tags,
    p_employee_token: input.employeeToken ?? null,
  })
  // Antes de la migración 0007 la función no existe y el lote se inserta directo, como antes.
  if (!result.error || !/register_batch/i.test(result.error.message) || input.employeeToken) return void check(result)
  check(
    await supabase.from('production_batches').insert({
      product_id: input.productId,
      quantity: input.quantity,
      container: input.container,
      prepared_on: input.preparedOn,
      consume_by: input.consumeBy,
      tags: input.tags,
    }),
  )
}
