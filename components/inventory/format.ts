import { CONTAINERS, MOVEMENT_TYPES, type Container, type Movement, type MovementType, type Product, type StockFilter } from './types'

// Precios en euros con separador de miles: 1.234,50 €
const currency = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 })
const time = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' })
const date = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

export const formatCurrency = (value: number) => currency.format(value)
const compactCurrency = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1 })
/** Moneda abreviada para espacios reducidos, ej. 12,3 mil €. */
export const formatCompactCurrency = (value: number) => compactCurrency.format(value)
const shortDay = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })
/** Fecha sin año, ej. 28 nov. */
export const formatShortDay = (iso: string) => shortDay.format(new Date(`${iso}T00:00:00`))

export function formatMovementTime(iso: string) {
  const value = new Date(iso)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (sameDay(value, today)) return `Hoy, ${time.format(value)}`
  if (sameDay(value, yesterday)) return `Ayer, ${time.format(value)}`
  return `${date.format(value)}, ${time.format(value)}`
}

export const movementMeta = (type: MovementType) => MOVEMENT_TYPES.find((item) => item.value === type) ?? MOVEMENT_TYPES[0]

export function productStatus(product: Pick<Product, 'stock' | 'min_stock'> & { active?: boolean }) {
  if (product.active === false) return { label: 'Inactivo', tone: 'off' }
  if (product.stock <= 0) return { label: 'Agotado', tone: 'out' }
  if (product.stock < product.min_stock) return { label: 'Stock bajo', tone: 'low' }
  return { label: 'Disponible', tone: 'ok' }
}

/** Debajo del mínimo (incluye agotados). Los productos inactivos nunca generan alerta. */
export const isLowStock = (product: Product) => product.active !== false && product.stock < product.min_stock

export function movementDetail(movement: Movement, productName: string, storeName: string) {
  return [
    `${productName} · ${movement.quantity} unidades · ${storeName}`,
    movement.comment,
    signedBy(movement),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Fecha local en formato YYYY-MM-DD (para inputs type="date"). */
export function toDateInput(value: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

export function matchesStockFilter(product: Product, filter: StockFilter) {
  return filter === 'all' || productStatus(product).tone === filter
}

export function formatContainer(quantity: number, container: Container) {
  const meta = CONTAINERS.find((item) => item.value === container) ?? CONTAINERS[0]
  return `${quantity} ${quantity === 1 ? meta.singular : meta.plural}`
}

const shortDate = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

/** Formatea una fecha YYYY-MM-DD sin desfase de zona horaria. */
export const formatDay = (value: string) => shortDate.format(new Date(`${value}T00:00:00`))

/** Estado de un lote según su fecha de consumo, comparado con la fecha local de hoy. */
export function batchStatus(consumeBy: string) {
  const today = toDateInput(new Date())
  if (consumeBy < today) return { label: 'Vencido', tone: 'out' }
  if (consumeBy === today) return { label: 'Consumir hoy', tone: 'low' }
  return { label: 'Vigente', tone: 'ok' }
}

/** Nombre a partir de una etiqueta antigua: "@recibe-juan" → "Recibe Juan" (igual que la migración 0008). */
export function tagToName(tag: string) {
  return tag
    .replace(/^@+/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .toLocaleLowerCase('es')
    .replace(/(^|\s)\S/g, (letter) => letter.toLocaleUpperCase('es'))
}

/** Empleado de un movimiento o lote; los registros anteriores a los PIN usan su primera etiqueta. */
export function signedBy(record: { employee_name?: string | null; tags: string[] }) {
  return record.employee_name ?? (record.tags[0] ? tagToName(record.tags[0]) : null)
}
