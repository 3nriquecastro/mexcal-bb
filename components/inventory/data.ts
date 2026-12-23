import type { SupabaseClient } from '@supabase/supabase-js'
import type { Category, Container, InventoryData, Movement, MovementType, Product, ProductionBatch, Store, Tag } from './types'

const MOVEMENTS_LIMIT = 1000

function check<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(translateError(result.error.message))
  return result.data as T
}

export function translateError(message: string) {
  if (/duplicate key value/i.test(message)) {
    if (/categories/i.test(message)) return 'Ya existe una categoría con ese nombre.'
    if (/stores/i.test(message)) return 'Ya existe una sucursal con ese nombre.'
    if (/tags/i.test(message)) return 'Esa etiqueta ya existe.'
    return 'Ese registro ya existe.'
  }
  if (/violates foreign key constraint/i.test(message)) {
    if (/stores/i.test(message) || /store_id/i.test(message)) return 'No se puede eliminar una sucursal que tiene productos o movimientos. Reasígnalos primero.'
    if (/categor/i.test(message)) return 'No se puede eliminar una categoría que tiene productos. Cámbialos de categoría primero.'
    return 'El registro está en uso y no se puede eliminar.'
  }
  if (/production_dates_check/i.test(message)) return 'La fecha de consumo no puede ser anterior a la de preparación.'
  if (/column .*active.* does not exist|could not find the 'active' column/i.test(message)) return 'Falta ejecutar la migración 0006_productos_activos.sql en Supabase.'
  if (/row-level security|permission denied/i.test(message)) return 'Tu usuario no tiene permiso para esta acción.'
  if (/JWT|not authenticated|No autenticado/i.test(message)) return 'Tu sesión expiró. Vuelve a iniciar sesión.'
  return message
}

const PRODUCT_COLUMNS = 'id, name, category_id, stock, min_stock, unit_price, store_id'

/** Si aún no se ejecuta la migración 0006, carga los productos sin la columna "active" (todos activos). */
async function loadProducts(supabase: SupabaseClient) {
  const result = await supabase.from('products').select(`${PRODUCT_COLUMNS}, active`).order('name')
  if (result.error && /active/i.test(result.error.message)) return supabase.from('products').select(PRODUCT_COLUMNS).order('name')
  return result
}

export async function loadInventory(supabase: SupabaseClient): Promise<InventoryData> {
  const [stores, products, movements, tags, categories, batches] = await Promise.all([
    supabase.from('stores').select('id, name').order('name'),
    loadProducts(supabase),
    supabase
      .from('movements')
      .select('id, product_id, store_id, type, quantity, comment, tags, created_by_email, created_at')
      .order('created_at', { ascending: false })
      .limit(MOVEMENTS_LIMIT),
    supabase.from('tags').select('id, name').order('name'),
    supabase.from('categories').select('id, name, is_production').order('name'),
    supabase
      .from('production_batches')
      .select('id, product_id, store_id, quantity, container, prepared_on, consume_by, tags, created_by_email, created_at')
      .order('prepared_on', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(MOVEMENTS_LIMIT),
  ])
  return {
    stores: check<Store[]>(stores),
    products: check<(Omit<Product, 'active'> & { active?: boolean })[]>(products).map((product) => ({ ...product, unit_price: Number(product.unit_price), active: product.active !== false })),
    movements: check<Movement[]>(movements),
    tags: check<Tag[]>(tags),
    categories: check<Category[]>(categories),
    batches: check<ProductionBatch[]>(batches),
  }
}

type Table = 'stores' | 'tags' | 'products' | 'categories' | 'production_batches'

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
  input: { productId: string; type: MovementType; quantity: number; comment: string; tags: string[] },
) {
  check(
    await supabase.rpc('register_movement', {
      p_product_id: input.productId,
      p_type: input.type,
      p_quantity: input.quantity,
      p_comment: input.comment,
      p_tags: input.tags,
    }),
  )
}

export async function registerBatch(
  supabase: SupabaseClient,
  input: { productId: string; quantity: number; container: Container; preparedOn: string; consumeBy: string; tags: string[] },
) {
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
