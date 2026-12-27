export type MovementType = 'entrada' | 'salida' | 'produccion' | 'ajuste'

export type Store = { id: string; name: string }

export type Product = {
  id: string
  name: string
  category_id: string | null
  stock: number
  min_stock: number
  unit_price: number
  store_id: string
  /** Falso en productos de temporada fuera de temporada: no cuentan en las alertas. */
  active: boolean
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
  /** Empleado que firmó con su PIN. */
  employee_name?: string | null
  created_at: string
}

export type Category = { id: string; name: string; is_production: boolean }
/** has_pin: falso en empleados que venían de las etiquetas y aún no tienen PIN. */
export type Employee = { id: string; name: string; active: boolean; has_pin: boolean }

export type Container = 'bac' | 'medio_bac' | 'cubeta'

export type ProductionBatch = {
  id: string
  product_id: string
  store_id: string
  quantity: number
  container: Container
  prepared_on: string
  consume_by: string
  tags: string[]
  created_by_email: string | null
  employee_name?: string | null
  created_at: string
}

export const CONTAINERS: { value: Container; singular: string; plural: string }[] = [
  { value: 'bac', singular: 'bac', plural: 'bacs' },
  { value: 'medio_bac', singular: 'medio bac', plural: 'medios bacs' },
  { value: 'cubeta', singular: 'cubeta', plural: 'cubetas' },
]

export type StockFilter = 'all' | 'ok' | 'low' | 'out' | 'off'

export type Role = 'admin' | 'operador'
export type CurrentUser = { email: string; name: string; role: Role }

export type InventoryData = {
  stores: Store[]
  products: Product[]
  movements: Movement[]
  categories: Category[]
  batches: ProductionBatch[]
  employees: Employee[]
}

export const ALL_STORES = 'all'

export const MOVEMENT_TYPES: { value: MovementType; label: string; title: string; direction: 'in' | 'out' }[] = [
  { value: 'entrada', label: 'Entrada', title: 'Entrada de inventario', direction: 'in' },
  { value: 'salida', label: 'Salida', title: 'Salida de inventario', direction: 'out' },
  { value: 'produccion', label: 'Producción', title: 'Entrada de producción', direction: 'in' },
  { value: 'ajuste', label: 'Ajuste (disminución)', title: 'Ajuste de inventario', direction: 'out' },
]
