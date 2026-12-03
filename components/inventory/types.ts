export type MovementType = 'entrada' | 'salida' | 'produccion' | 'ajuste'

export type Store = { id: string; name: string }

export type Product = {
  id: string
  name: string
  sku: string
  category: string
  stock: number
  min_stock: number
  unit_price: number
  store_id: string
}

export type Movement = {
  id: string
  product_id: string
  store_id: string
  type: MovementType
  quantity: number
  comment: string | null
  tags: string[]
  created_by_email: string | null
  created_at: string
}

export type Tag = { id: string; name: string }

export type Role = 'admin' | 'operador'
export type CurrentUser = { email: string; name: string; role: Role }

export type InventoryData = {
  stores: Store[]
  products: Product[]
  movements: Movement[]
  tags: Tag[]
}

export const ALL_STORES = 'all'

export const CATEGORIES = ['Bebidas', 'Alimentos', 'Insumos', 'Producción', 'Limpieza y desechables'] as const
export const PRODUCTION_CATEGORY = 'Producción'

export const MOVEMENT_TYPES: { value: MovementType; label: string; title: string; direction: 'in' | 'out' }[] = [
  { value: 'entrada', label: 'Entrada', title: 'Entrada de inventario', direction: 'in' },
  { value: 'salida', label: 'Salida', title: 'Salida de inventario', direction: 'out' },
  { value: 'produccion', label: 'Producción', title: 'Entrada de producción', direction: 'in' },
  { value: 'ajuste', label: 'Ajuste (disminución)', title: 'Ajuste de inventario', direction: 'out' },
]
