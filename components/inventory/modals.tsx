'use client'

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { X } from 'lucide-react'
import { registerMovement, upsertRow } from './data'
import {
  ALL_STORES, CATEGORIES, MOVEMENT_TYPES,
  type MovementType, type Product, type Store, type Tag,
} from './types'

/** Ejecuta una mutación y recarga los datos. Devuelve el mensaje de error o null. */
export type Mutate = (action: () => Promise<unknown>, reportGlobally?: boolean) => Promise<string | null>

/** Diálogo modal accesible: atrapa el foco, cierra con Escape y devuelve el foco al cerrar. */
function Dialog({ titleId, onClose, onSubmit, children }: { titleId: string; onClose: () => void; onSubmit: (event: FormEvent) => void; children: ReactNode }) {
  const ref = useRef<HTMLFormElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const focusable = () =>
      Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])') ?? [])
    focusable()[0]?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const elements = focusable()
      if (!elements.length) return
      const first = elements[0]
      const last = elements[elements.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [])

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <form ref={ref} className="movement-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={onSubmit}>
        {children}
      </form>
    </div>
  )
}

function DialogHeader({ id, title, subtitle, onClose }: { id: string; title: string; subtitle: string; onClose: () => void }) {
  return (
    <div className="modal-header">
      <div>
        <h2 id={id}>{title}</h2>
        <p>{subtitle}</p>
      </div>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
        <X />
      </button>
    </div>
  )
}

export function MovementModal({
  products, stores, tags, initialStore, supabase, mutate, onClose,
}: {
  products: Product[]
  stores: Store[]
  tags: Tag[]
  initialStore: string
  supabase: SupabaseClient
  mutate: Mutate
  onClose: () => void
}) {
  const [storeId, setStoreId] = useState(initialStore !== ALL_STORES ? initialStore : (stores[0]?.id ?? ''))
  const available = products.filter((product) => product.store_id === storeId)
  const [productId, setProductId] = useState(available[0]?.id ?? '')
  const [type, setType] = useState<MovementType>('entrada')
  const [quantity, setQuantity] = useState('1')
  const [comment, setComment] = useState('')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const product = available.find((item) => item.id === productId)
  const direction = MOVEMENT_TYPES.find((item) => item.value === type)?.direction

  const changeStore = (value: string) => {
    setStoreId(value)
    const next = products.filter((item) => item.store_id === value)
    setProductId((current) => (next.some((item) => item.id === current) ? current : (next[0]?.id ?? '')))
  }
  const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const amount = Number(quantity)
    if (!product) return setError('Selecciona un producto de la sucursal.')
    if (!Number.isInteger(amount) || amount <= 0) return setError('La cantidad debe ser un número entero positivo.')
    if (direction === 'out' && amount > product.stock) return setError(`La cantidad supera las existencias disponibles (${product.stock}).`)
    setError(null)
    setSaving(true)
    const failure = await mutate(
      () => registerMovement(supabase, { productId: product.id, type, quantity: amount, comment, tags: selectedTags }),
      false,
    )
    setSaving(false)
    if (failure) setError(failure)
    else onClose()
  }

  return (
    <Dialog titleId="movement-dialog-title" onClose={onClose} onSubmit={submit}>
      <DialogHeader id="movement-dialog-title" title="Registrar movimiento" subtitle="Actualiza las existencias sin salir del panel." onClose={onClose} />
      <label>
        Sucursal
        <select value={storeId} onChange={(event) => changeStore(event.target.value)} required>
          {stores.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Producto
        <select value={productId} onChange={(event) => setProductId(event.target.value)} required disabled={!available.length}>
          {!available.length && <option value="">No hay productos en esta sucursal</option>}
          {available.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · {item.stock} uds.
            </option>
          ))}
        </select>
      </label>
      <label>
        Tipo
        <select value={type} onChange={(event) => setType(event.target.value as MovementType)}>
          {MOVEMENT_TYPES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Cantidad
        <input type="number" min="1" step="1" max={direction === 'out' ? product?.stock : undefined} value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
      </label>
      <label>
        Comentario opcional
        <input value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Motivo de la operación" maxLength={300} />
      </label>
      {tags.length > 0 && (
        <fieldset className="tag-field">
          <legend>Etiquetas</legend>
          <div className="tag-options">
            {tags.map((tag) => (
              <button type="button" key={tag.id} aria-pressed={selectedTags.includes(tag.name)} className={`tag-option ${selectedTags.includes(tag.name) ? 'selected' : ''}`} onClick={() => setSelectedTags((current) => toggle(current, tag.name))}>
                {tag.name}
              </button>
            ))}
          </div>
          <small>Selecciona una o más etiquetas para clasificar el movimiento.</small>
        </fieldset>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="outline-button" onClick={onClose}>
          Cancelar
        </button>
        <button className="primary-button" type="submit" disabled={saving || !product}>
          {saving ? 'Guardando…' : 'Guardar movimiento'}
        </button>
      </div>
    </Dialog>
  )
}

export function ProductModal({
  product, defaultCategory, defaultStore, stores, supabase, mutate, onClose,
}: {
  product: Product | null
  defaultCategory?: string
  defaultStore?: string
  stores: Store[]
  supabase: SupabaseClient
  mutate: Mutate
  onClose: () => void
}) {
  const [form, setForm] = useState({
    name: product?.name ?? '',
    sku: product?.sku ?? '',
    category: product?.category ?? defaultCategory ?? CATEGORIES[0],
    stock: String(product?.stock ?? 0),
    min: String(product?.min_stock ?? 0),
    price: String(product?.unit_price ?? 0),
    store: product?.store_id ?? defaultStore ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const name = form.name.trim()
    const sku = form.sku.trim().toUpperCase()
    const stock = Number(form.stock)
    const min = Number(form.min)
    const price = Number(form.price)
    if (!name || !sku) return setError('El nombre y el SKU son obligatorios.')
    if (!stores.some((item) => item.id === form.store)) return setError('Selecciona una sucursal válida.')
    if (!Number.isInteger(stock) || stock < 0 || !Number.isInteger(min) || min < 0) return setError('Existencias y mínimo deben ser enteros no negativos.')
    if (!Number.isFinite(price) || price < 0) return setError('El precio unitario debe ser un número no negativo.')
    setError(null)
    setSaving(true)
    const values: Record<string, unknown> = { name, sku, category: form.category, min_stock: min, unit_price: price, store_id: form.store }
    // Las existencias de un producto existente solo cambian mediante movimientos (queda historial).
    if (!product) values.stock = stock
    const failure = await mutate(() => upsertRow(supabase, 'products', values, product?.id), false)
    setSaving(false)
    if (failure) setError(failure)
    else onClose()
  }

  const categories: string[] = [...CATEGORIES]
  if (product && !categories.includes(product.category)) categories.push(product.category)

  return (
    <Dialog titleId="product-dialog-title" onClose={onClose} onSubmit={submit}>
      <DialogHeader id="product-dialog-title" title={product ? 'Editar producto' : 'Añadir producto'} subtitle="Datos del producto en el catálogo de la sucursal." onClose={onClose} />
      <label>
        Nombre del producto
        <input value={form.name} onChange={set('name')} placeholder="Ej. Mezcal Espadín 750 ml" required />
      </label>
      <label>
        SKU
        <input value={form.sku} onChange={set('sku')} placeholder="Ej. MZE-750-009" required />
      </label>
      <label>
        Categoría
        <select value={form.category} onChange={set('category')}>
          {categories.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>
      </label>
      <label>
        Sucursal
        <select value={form.store} onChange={set('store')} required>
          {!form.store && <option value="">Selecciona una sucursal</option>}
          {stores.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div className="form-grid">
        <label>
          Existencias {product ? 'actuales' : 'iniciales'}
          <input type="number" min="0" step="1" value={form.stock} onChange={set('stock')} required disabled={!!product} />
          {product && <small className="field-hint">Usa “Registrar movimiento” para cambiarlas.</small>}
        </label>
        <label>
          Mínimo
          <input type="number" min="0" step="1" value={form.min} onChange={set('min')} required />
        </label>
      </div>
      <label>
        Precio unitario (MXN)
        <input type="number" min="0" step="0.01" value={form.price} onChange={set('price')} required />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="outline-button" onClick={onClose}>
          Cancelar
        </button>
        <button className="primary-button" type="submit" disabled={saving || !stores.length}>
          {saving ? 'Guardando…' : 'Guardar producto'}
        </button>
      </div>
    </Dialog>
  )
}
