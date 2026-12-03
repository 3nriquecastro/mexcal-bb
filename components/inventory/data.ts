import type { SupabaseClient } from '@supabase/supabase-js'
import type { InventoryData, Movement, MovementType, Product, Store, Tag } from './types'

const MOVEMENTS_LIMIT = 1000

function check<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(translateError(result.error.message))
  return result.data as T
}

export function translateError(message: string) {
  if (/duplicate key value/i.test(message)) {
    if (/sku/i.test(message)) return 'Ya existe un producto con ese SKU.'
    if (/stores/i.test(message)) return 'Ya existe una sucursal con ese nombre.'
    if (/tags/i.test(message)) return 'Esa etiqueta ya existe.'
    return 'Ese registro ya existe.'
  }
  if (/violates foreign key constraint/i.test(message)) {
    if (/stores/i.test(message) || /store_id/i.test(message)) return 'No se puede eliminar una sucursal que tiene productos o movimientos. Reasígnalos primero.'
    return 'El registro está en uso y no se puede eliminar.'
  }
  if (/row-level security|permission denied/i.test(message)) return 'Tu usuario no tiene permiso para esta acción.'
  if (/JWT|not authenticated|No autenticado/i.test(message)) return 'Tu sesión expiró. Vuelve a iniciar sesión.'
  return message
}

export async function loadInventory(supabase: SupabaseClient): Promise<InventoryData> {
  const [stores, products, movements, tags] = await Promise.all([
    supabase.from('stores').select('id, name').order('name'),
    supabase.from('products').select('id, name, sku, category, stock, min_stock, unit_price, store_id').order('name'),
    supabase
      .from('movements')
      .select('id, product_id, store_id, type, quantity, comment, tags, created_by_email, created_at')
      .order('created_at', { ascending: false })
      .limit(MOVEMENTS_LIMIT),
    supabase.from('tags').select('id, name').order('name'),
  ])
  return {
    stores: check<Store[]>(stores),
    products: check<Product[]>(products).map((product) => ({ ...product, unit_price: Number(product.unit_price) })),
    movements: check<Movement[]>(movements),
    tags: check<Tag[]>(tags),
  }
}

type Table = 'stores' | 'tags' | 'products'

export async function upsertRow(supabase: SupabaseClient, table: Table, values: Record<string, unknown>, id?: string | null) {
  const query = id ? supabase.from(table).update(values).eq('id', id) : supabase.from(table).insert(values)
  check(await query)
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
