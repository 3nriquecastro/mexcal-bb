'use client'

import { useEffect, useRef, useState, type FocusEvent, type FormEvent, type ReactNode, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ArrowDownToLine, ArrowUpFromLine, Check, KeyRound, Minus, Plus, Save, TriangleAlert, UserCheck, Users, X, type LucideIcon } from 'lucide-react'
import { findOrCreateCategory, insertRow, registerBatch, registerMovement, saveEmployee, translateError, upsertRow, verifyEmployeePin } from './data'
import { toDateInput } from './format'
import {
  ALL_STORES, CONTAINERS, MOVEMENT_TYPES,
  type Category, type Container, type Employee, type MovementType, type Product, type Store,
} from './types'

/** Ejecuta una mutación y recarga los datos. Devuelve el mensaje de error o null. */
export type Mutate = (action: () => Promise<unknown>, reportGlobally?: boolean) => Promise<string | null>

/** Al tocar un campo numérico se selecciona su valor: lo que escribas lo reemplaza, sin borrar el 0 o el 1. */
function selectNumberOnFocus(event: FocusEvent<HTMLFormElement>) {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || input.type !== 'number') return
  // iOS selecciona solo después de terminar de enfocar.
  setTimeout(() => input.select(), 0)
}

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
      <form ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={onSubmit} onFocus={selectNumberOnFocus}>
        {children}
      </form>
    </div>
  )
}

function DialogHeader({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  return (
    <div className="modal-header">
      <h2 id={id}>{title}</h2>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
        <X aria-hidden />
      </button>
    </div>
  )
}

/** Selección de etiquetas; el administrador también puede crear nuevas desde aquí. */
const TYPE_ICONS: Record<MovementType, LucideIcon> = {
  entrada: ArrowDownToLine,
  salida: ArrowUpFromLine,
  produccion: ArrowDownToLine,
  ajuste: Minus,
}

export type Signer = { id: string; name: string; token: string }

const onlyDigits = (value: string) => value.replace(/\D/g, '').slice(0, 4)

/** Campo de PIN de 4 números con teclado numérico. */
function PinInput({ value, onChange, label, inputRef, readOnly, placeholder = 'PIN' }: {
  value: string
  onChange: (digits: string) => void
  label: string
  inputRef?: RefObject<HTMLInputElement | null>
  readOnly?: boolean
  placeholder?: string
}) {
  return (
    <input
      ref={inputRef}
      className="pin-input"
      type="password"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      placeholder={placeholder}
      aria-label={label}
      value={value}
      onChange={(event) => onChange(onlyDigits(event.target.value))}
      onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
      readOnly={readOnly}
    />
  )
}

/**
 * Empleado que registra: se elige su nombre y se escribe su PIN (se comprueba en el servidor).
 * Un empleado sin PIN no puede firmar; el administrador puede asignárselo aquí mismo o dar de alta uno nuevo.
 */
function EmployeePicker({ employees, required, isAdmin, supabase, mutate, signer, onChange }: {
  employees: Employee[]
  required: boolean
  isAdmin: boolean
  supabase: SupabaseClient
  mutate: Mutate
  signer: Signer | null
  onChange: (signer: Signer | null) => void
}) {
  const [chosenId, setChosenId] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState({ name: '', pin: '' })
  const pinRef = useRef<HTMLInputElement>(null)
  const chosen = employees.find((item) => item.id === chosenId)
  const focusPin = () => setTimeout(() => pinRef.current?.focus(), 0)

  const choose = (id: string) => {
    setChosenId(id === chosenId ? '' : id)
    setPin('')
    setError(null)
    onChange(null)
    if (id !== chosenId) focusPin()
  }

  const verify = async (digits: string) => {
    if (!chosen) return
    setBusy(true)
    try {
      const token = await verifyEmployeePin(supabase, chosen.id, digits)
      setError(null)
      onChange({ id: chosen.id, name: chosen.name, token })
    } catch (err) {
      setError(translateError(err instanceof Error ? err.message : 'No se pudo comprobar el PIN.'))
      setPin('')
      focusPin()
    } finally {
      setBusy(false)
    }
  }

  const typePin = (digits: string) => {
    setPin(digits)
    setError(null)
    // Se comprueba solo al escribir el cuarto número, sin botón extra.
    if (digits.length === 4) void verify(digits)
  }

  // Administrador: asigna el PIN que falta. Después el empleado lo escribe para firmar.
  const assignPin = async () => {
    if (!chosen || pin.length !== 4) return setError('El PIN debe tener exactamente 4 números.')
    setBusy(true)
    const failure = await mutate(() => saveEmployee(supabase, { id: chosen.id, name: chosen.name, pin, active: true }), false)
    setBusy(false)
    setPin('')
    setError(failure)
    if (!failure) focusPin()
  }

  const createEmployee = async () => {
    const name = draft.name.trim().replace(/\s+/g, ' ')
    if (!name) return setError('Escribe el nombre del empleado.')
    if (draft.pin.length !== 4) return setError('Asigna un PIN de 4 números.')
    setBusy(true)
    let id: string | null = null
    const failure = await mutate(async () => {
      id = await saveEmployee(supabase, { id: null, name, pin: draft.pin, active: true })
    }, false)
    setBusy(false)
    if (failure) return setError(failure)
    setError(null)
    setCreating(false)
    setDraft({ name: '', pin: '' })
    if (id) {
      setChosenId(id)
      focusPin()
    }
  }

  if (signer) {
    return (
      <div className="employee-sign signed">
        <UserCheck aria-hidden size={20} />
        <span>
          Registra <strong>{signer.name}</strong>
        </span>
        <button type="button" className="link-action" onClick={() => choose('')}>
          Cambiar
        </button>
      </div>
    )
  }

  return (
    <fieldset className="employee-sign">
      <legend>
        <Users aria-hidden size={16} />
        Empleado{required ? '' : ' (opcional)'}
      </legend>
      {employees.length > 0 ? (
        <div className="tag-options" role="group" aria-label="Elige al empleado">
          {employees.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={chosenId === item.id}
              className={`tag-option ${chosenId === item.id ? 'selected' : ''} ${item.has_pin ? '' : 'no-pin'}`}
              onClick={() => choose(item.id)}
              title={item.has_pin ? undefined : 'Sin PIN asignado'}
            >
              {chosenId === item.id && <Check aria-hidden size={14} />}
              {item.name}
              {!item.has_pin && <TriangleAlert aria-label="sin PIN" size={13} />}
            </button>
          ))}
        </div>
      ) : (
        <small className="field-hint">{isAdmin ? 'Aún no hay empleados. Da de alta el primero:' : 'Aún no hay empleados. Pide al administrador que los dé de alta.'}</small>
      )}

      {chosen && chosen.has_pin && (
        <div className="employee-row">
          <span className="employee-row-label">PIN de {chosen.name}</span>
          <PinInput inputRef={pinRef} value={pin} onChange={typePin} label={`PIN de ${chosen.name}`} readOnly={busy} />
        </div>
      )}
      {chosen && !chosen.has_pin && !isAdmin && (
        <small className="field-hint field-warning" role="alert">{chosen.name} aún no tiene PIN. Pide al administrador que se lo asigne.</small>
      )}
      {chosen && !chosen.has_pin && isAdmin && (
        <div className="employee-row">
          <span className="employee-row-label field-warning">{chosen.name} no tiene PIN. Asígnale uno:</span>
          <PinInput inputRef={pinRef} value={pin} onChange={setPin} label={`Nuevo PIN para ${chosen.name}`} readOnly={busy} />
          <button type="button" className="button button-secondary" onClick={() => void assignPin()} disabled={busy || pin.length !== 4}>
            <KeyRound aria-hidden size={18} />
            Guardar
          </button>
        </div>
      )}

      {isAdmin && (creating || !employees.length ? (
        <div className="employee-row">
          <input
            value={draft.name}
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
            onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
            placeholder="Nombre del empleado"
            aria-label="Nombre del nuevo empleado"
            maxLength={60}
          />
          <PinInput value={draft.pin} onChange={(digits) => setDraft((current) => ({ ...current, pin: digits }))} label="PIN del nuevo empleado" />
          <button type="button" className="button button-secondary" onClick={() => void createEmployee()} disabled={busy}>
            <Plus aria-hidden size={18} />
            Crear
          </button>
        </div>
      ) : (
        <button type="button" className="inline-link" onClick={() => setCreating(true)}>
          <Plus aria-hidden size={16} />
          Nuevo empleado
        </button>
      ))}

      {error ? (
        <small className="field-hint field-error" role="alert">{error}</small>
      ) : (
        chosen?.has_pin && <small className="field-hint">{busy ? 'Comprobando…' : 'Escribe el PIN de 4 números.'}</small>
      )}
    </fieldset>
  )
}

const NEW_PRODUCT = '__new_product__'

/** Enlace común a los formularios de movimiento y producción para dar de alta un producto que no existe. */
function CreateProductLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="inline-link" onClick={onClick}>
      <Plus aria-hidden size={14} />
      ¿No está? Crear producto nuevo
    </button>
  )
}

export function MovementModal({
  products, stores, isAdmin, employees, requirePin, initialStore, initialProduct, onCreateProduct, supabase, mutate, onClose,
}: {
  /** Empleados activos que firman con PIN. */
  employees: Employee[]
  /** Colaborador con empleados dados de alta: no puede guardar sin PIN. */
  requirePin: boolean
  /** Producto preseleccionado (por ejemplo, recién creado). */
  initialProduct?: string
  /** Solo administrador: abre el alta de producto desde este formulario. */
  onCreateProduct?: () => void
  products: Product[]
  stores: Store[]
  /** El administrador no necesita PIN y puede asignarlo o dar de alta empleados desde aquí. */
  isAdmin: boolean
  initialStore: string
  supabase: SupabaseClient
  mutate: Mutate
  onClose: () => void
}) {
  const preselected = products.find((item) => item.id === initialProduct)
  const [storeId, setStoreId] = useState(preselected?.store_id ?? (initialStore !== ALL_STORES ? initialStore : (stores[0]?.id ?? '')))
  const available = products.filter((product) => product.store_id === storeId)
  const [productId, setProductId] = useState(preselected?.id ?? available[0]?.id ?? '')
  const [type, setType] = useState<MovementType>('entrada')
  const [quantity, setQuantity] = useState('1')
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [signer, setSigner] = useState<Signer | null>(null)
  const product = available.find((item) => item.id === productId)
  const direction = MOVEMENT_TYPES.find((item) => item.value === type)?.direction

  const changeStore = (value: string) => {
    setStoreId(value)
    const next = products.filter((item) => item.store_id === value)
    setProductId((current) => (next.some((item) => item.id === current) ? current : (next[0]?.id ?? '')))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const amount = Number(quantity)
    if (!product) return setError('Selecciona un producto de la sucursal.')
    if (!Number.isInteger(amount) || amount <= 0) return setError('La cantidad debe ser un número entero positivo.')
    if (direction === 'out' && amount > product.stock) return setError(`La cantidad supera las existencias disponibles (${product.stock}).`)
    if (requirePin && !signer) return setError('Elige al empleado y escribe su PIN.')
    setError(null)
    setSaving(true)
    const failure = await mutate(
      () => registerMovement(supabase, { productId: product.id, type, quantity: amount, comment, tags: [], employeeToken: signer?.token }),
      false,
    )
    setSaving(false)
    if (failure && /PIN/.test(failure)) setSigner(null)
    if (failure) setError(failure)
    else onClose()
  }

  return (
    <Dialog titleId="movement-dialog-title" onClose={onClose} onSubmit={submit}>
      <DialogHeader id="movement-dialog-title" title="Registrar movimiento" onClose={onClose} />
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
        <select
          value={productId}
          onChange={(event) => (event.target.value === NEW_PRODUCT ? onCreateProduct?.() : setProductId(event.target.value))}
          required
          disabled={!available.length && !onCreateProduct}
        >
          {!available.length && <option value="">No hay productos en esta sucursal</option>}
          {available.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · {item.stock} uds.{item.active ? '' : ' · inactivo'}
            </option>
          ))}
          {onCreateProduct && <option value={NEW_PRODUCT}>+ Nuevo producto…</option>}
        </select>
        {onCreateProduct ? (
          <CreateProductLink onClick={onCreateProduct} />
        ) : (
          !available.length && <small className="field-hint">Pide al administrador que dé de alta los productos.</small>
        )}
      </label>
      <fieldset className="choice-field">
        <legend>Tipo</legend>
        <div className="choice-options">
          {/* La producción se registra por lotes en su propia sección. */}
          {MOVEMENT_TYPES.filter((item) => item.value !== 'produccion').map((item) => {
            const Icon = TYPE_ICONS[item.value]
            return (
              <button type="button" key={item.value} aria-pressed={type === item.value} className={`choice choice-${item.value} ${type === item.value ? 'selected' : ''}`} onClick={() => setType(item.value)}>
                <Icon aria-hidden size={20} />
                {item.value === 'ajuste' ? 'Ajuste' : item.label}
              </button>
            )
          })}
        </div>
      </fieldset>
      <label>
        Cantidad
        <input type="number" inputMode="numeric" min="1" step="1" max={direction === 'out' ? product?.stock : undefined} value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
      </label>
      <label>
        Comentario opcional
        <input value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Motivo de la operación" maxLength={300} />
      </label>
      <EmployeePicker employees={employees} required={requirePin} isAdmin={isAdmin} supabase={supabase} mutate={mutate} signer={signer} onChange={(next) => { setSigner(next); if (next) setError(null) }} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>
          <X aria-hidden size={18} />
          Cancelar
        </button>
        <button className="button" type="submit" disabled={saving || !product}>
          <Save aria-hidden size={18} />
          {saving ? 'Guardando…' : 'Guardar movimiento'}
        </button>
      </div>
    </Dialog>
  )
}

const NEW_CATEGORY = '__new__'

export function ProductModal({
  product, defaultCategory, defaultStore, preferProduction = false, stores, categories, supabase, mutate, onCreated, onClose,
}: {
  product: Product | null
  defaultCategory?: string
  /** Abierto desde Producción: la nueva categoría se marca como de producción y se avisa si la elegida no lo es. */
  preferProduction?: boolean
  /** Se llama con el id del producto recién creado. */
  onCreated?: (productId: string, categoryIsProduction: boolean) => void
  defaultStore?: string
  stores: Store[]
  categories: Category[]
  supabase: SupabaseClient
  mutate: Mutate
  onClose: () => void
}) {
  const [form, setForm] = useState({
    name: product?.name ?? '',
    category: product?.category_id ?? defaultCategory ?? (preferProduction ? undefined : categories[0]?.id) ?? NEW_CATEGORY,
    // Vacíos en un producto nuevo (cuentan como 0) para escribir directo sin borrar nada.
    stock: product ? String(product.stock) : '',
    min: product ? String(product.min_stock) : '',
    price: product ? String(product.unit_price) : '',
    store: product?.store_id ?? defaultStore ?? '',
  })
  const [active, setActive] = useState(product?.active ?? true)
  const [newCategory, setNewCategory] = useState({ name: '', isProduction: preferProduction })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const creatingCategory = form.category === NEW_CATEGORY
  const selectedCategory = categories.find((item) => item.id === form.category)
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const name = form.name.trim()
    const stock = Number(form.stock || 0)
    const min = Number(form.min || 0)
    const price = Number(form.price || 0)
    if (!name) return setError('El nombre es obligatorio.')
    const categoryName = newCategory.name.trim().replace(/\s+/g, ' ')
    if (creatingCategory ? !categoryName : !selectedCategory) return setError(creatingCategory ? 'Escribe el nombre de la nueva categoría.' : 'Selecciona una categoría.')
    if (!stores.some((item) => item.id === form.store)) return setError('Selecciona una sucursal válida.')
    if (!Number.isInteger(stock) || stock < 0 || !Number.isInteger(min) || min < 0) return setError('Existencias y mínimo deben ser enteros no negativos.')
    if (!Number.isFinite(price) || price < 0) return setError('El precio unitario debe ser un número no negativo.')
    setError(null)
    setSaving(true)
    let createdId: string | null = null
    const failure = await mutate(async () => {
      // La categoría nueva se crea en el mismo paso; si ya existía con ese nombre, se reutiliza.
      const categoryId = creatingCategory ? await findOrCreateCategory(supabase, categoryName, newCategory.isProduction) : form.category
      const values: Record<string, unknown> = { name, category_id: categoryId, min_stock: min, unit_price: price, store_id: form.store }
      // Solo se envía si cambia, para no depender de la migración 0006 al editar otros datos.
      if (active !== (product?.active ?? true)) values.active = active
      // Las existencias de un producto existente solo cambian mediante movimientos (queda historial).
      if (product) await upsertRow(supabase, 'products', values, product.id)
      else createdId = await insertRow(supabase, 'products', { ...values, stock })
    }, false)
    setSaving(false)
    if (failure) return setError(failure)
    if (createdId) onCreated?.(createdId, creatingCategory ? newCategory.isProduction : Boolean(selectedCategory?.is_production))
    onClose()
  }

  return (
    <Dialog titleId="product-dialog-title" onClose={onClose} onSubmit={submit}>
      <DialogHeader id="product-dialog-title" title={product ? 'Editar producto' : 'Añadir producto'} onClose={onClose} />
      <label>
        Nombre del producto
        <input value={form.name} onChange={set('name')} placeholder="Ej. Tortillas de maíz" required />
      </label>
      <label>
        Categoría
        <select value={form.category} onChange={set('category')} required>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
              {category.is_production ? ' · producción' : ''}
            </option>
          ))}
          <option value={NEW_CATEGORY}>+ Nueva categoría…</option>
        </select>
        {preferProduction && selectedCategory && !selectedCategory.is_production && (
          <small className="field-hint field-warning">Esta categoría no es de producción: el producto no aparecerá en Producción.</small>
        )}
      </label>
      {creatingCategory && (
        <div className="new-category">
          <label>
            Nombre de la nueva categoría
            <input value={newCategory.name} onChange={(event) => setNewCategory((current) => ({ ...current, name: event.target.value }))} placeholder="Ej. Carne" required autoFocus />
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={newCategory.isProduction} onChange={(event) => setNewCategory((current) => ({ ...current, isProduction: event.target.checked }))} />
            De producción (sus productos aparecen en Producción)
          </label>
        </div>
      )}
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
      <div className="form-grid form-grid-3">
        <label>
          Existencias
          <input type="number" inputMode="numeric" min="0" step="1" placeholder="0" value={form.stock} onChange={set('stock')} disabled={!!product} />
          {product && <small className="field-hint">Usa “Registrar movimiento” para cambiarlas.</small>}
        </label>
        <label>
          Mínimo
          <input type="number" inputMode="numeric" min="0" step="1" placeholder="0" value={form.min} onChange={set('min')} />
        </label>
        <label>
          Precio (€)
          <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0" value={form.price} onChange={set('price')} />
        </label>
      </div>
      <label className="checkbox toggle-field">
        <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
        Activo
        <small className="field-hint">Desactívalo en productos de temporada: siguen en el inventario pero no aparecen en las alertas.</small>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>
          <X aria-hidden size={18} />
          Cancelar
        </button>
        <button className="button" type="submit" disabled={saving || !stores.length}>
          <Save aria-hidden size={18} />
          {saving ? 'Guardando…' : 'Guardar producto'}
        </button>
      </div>
    </Dialog>
  )
}

export function BatchModal({
  products, storeNames, isAdmin, employees, requirePin, initialStore, initialProduct, onCreateProduct, supabase, mutate, onClose,
}: {
  employees: Employee[]
  requirePin: boolean
  /** Solo administrador: abre el alta de un producto de producción (y su categoría) desde este formulario. */
  onCreateProduct?: () => void
  /** Productos de categorías de producción. */
  products: Product[]
  /** Producto preseleccionado al abrir desde la lista de producción. */
  initialProduct?: string
  storeNames: Map<string, string>
  /** El administrador no necesita PIN y puede asignarlo o dar de alta empleados desde aquí. */
  isAdmin: boolean
  initialStore: string
  supabase: SupabaseClient
  mutate: Mutate
  onClose: () => void
}) {
  // Con filtro de sucursal solo se listan sus productos, salvo el preseleccionado (por ejemplo, recién creado en otra).
  const options = initialStore === ALL_STORES ? products : products.filter((product) => product.store_id === initialStore || product.id === initialProduct)
  const today = toDateInput(new Date())
  const [productId, setProductId] = useState(options.some((product) => product.id === initialProduct) ? initialProduct! : (options[0]?.id ?? ''))
  const [quantity, setQuantity] = useState('1')
  const [container, setContainer] = useState<Container>('bac')
  const [preparedOn, setPreparedOn] = useState(today)
  const [consumeBy, setConsumeBy] = useState(today)
  const [signer, setSigner] = useState<Signer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const changePrepared = (value: string) => {
    setPreparedOn(value)
    if (consumeBy < value) setConsumeBy(value)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const amount = Number(quantity)
    if (!options.some((product) => product.id === productId)) return setError('Selecciona un producto.')
    if (!Number.isInteger(amount) || amount <= 0) return setError('La cantidad debe ser un número entero positivo.')
    if (!preparedOn || !consumeBy) return setError('Indica la fecha de preparación y la de consumo.')
    if (consumeBy < preparedOn) return setError('La fecha de consumo no puede ser anterior a la de preparación.')
    if (requirePin && !signer) return setError('Elige al empleado y escribe su PIN.')
    setError(null)
    setSaving(true)
    const failure = await mutate(
      () => registerBatch(supabase, { productId, quantity: amount, container, preparedOn, consumeBy, tags: [], employeeToken: signer?.token }),
      false,
    )
    setSaving(false)
    if (failure && /PIN/.test(failure)) setSigner(null)
    if (failure) setError(failure)
    else onClose()
  }

  return (
    <Dialog titleId="batch-dialog-title" onClose={onClose} onSubmit={submit}>
      <DialogHeader id="batch-dialog-title" title="Registrar producción" onClose={onClose} />
      <label>
        Producto
        <select
          value={productId}
          onChange={(event) => (event.target.value === NEW_PRODUCT ? onCreateProduct?.() : setProductId(event.target.value))}
          required
          disabled={!options.length && !onCreateProduct}
        >
          {!options.length && <option value="">No hay productos de producción</option>}
          {options.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
              {product.active ? '' : ' · inactivo'}
              {initialStore === ALL_STORES ? ` · ${storeNames.get(product.store_id) ?? ''}` : ''}
            </option>
          ))}
          {onCreateProduct && <option value={NEW_PRODUCT}>+ Nuevo producto…</option>}
        </select>
        {onCreateProduct ? (
          <CreateProductLink onClick={onCreateProduct} />
        ) : (
          !options.length && <small className="field-hint">Pide al administrador que cree los productos de producción.</small>
        )}
      </label>
      <div className="form-grid">
        <label>
          Cantidad
          <input type="number" inputMode="numeric" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
        </label>
        <label>
          Recipiente
          <select value={container} onChange={(event) => setContainer(event.target.value as Container)}>
            {CONTAINERS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.singular.charAt(0).toUpperCase() + item.singular.slice(1)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="form-grid">
        <label>
          Fecha de preparación
          <input type="date" value={preparedOn} max={today} onChange={(event) => changePrepared(event.target.value)} required />
        </label>
        <label>
          Fecha de consumo
          <input type="date" value={consumeBy} min={preparedOn} onChange={(event) => setConsumeBy(event.target.value)} required />
        </label>
      </div>
      <EmployeePicker employees={employees} required={requirePin} isAdmin={isAdmin} supabase={supabase} mutate={mutate} signer={signer} onChange={(next) => { setSigner(next); if (next) setError(null) }} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>
          <X aria-hidden size={18} />
          Cancelar
        </button>
        <button className="button" type="submit" disabled={saving || !options.length}>
          <Save aria-hidden size={18} />
          {saving ? 'Guardando…' : 'Guardar producción'}
        </button>
      </div>
    </Dialog>
  )
}
