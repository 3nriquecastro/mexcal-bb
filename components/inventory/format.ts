import { MOVEMENT_TYPES, type Movement, type MovementType, type Product } from './types'

const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 })
const time = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' })
const date = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

export const formatCurrency = (value: number) => currency.format(value)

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

export function initials(text: string) {
  const base = text.includes('@') ? text.split('@')[0].replace(/[._-]+/g, ' ') : text
  return (
    base
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '?'
  )
}

export const movementMeta = (type: MovementType) => MOVEMENT_TYPES.find((item) => item.value === type) ?? MOVEMENT_TYPES[0]

export function productStatus(product: Pick<Product, 'stock' | 'min_stock'>) {
  if (product.stock <= 0) return { label: 'Agotado', tone: 'red' }
  if (product.stock < product.min_stock) return { label: 'Stock bajo', tone: 'amber' }
  return { label: 'Disponible', tone: 'green' }
}

export const isLowStock = (product: Product) => product.stock < product.min_stock

export function movementDetail(movement: Movement, productName: string, storeName: string) {
  return [
    `${productName} · ${movement.quantity} unidades · ${storeName}`,
    movement.comment,
    movement.tags.length ? movement.tags.join(' ') : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Fecha local en formato YYYY-MM-DD (para inputs type="date"). */
export function toDateInput(value: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}
