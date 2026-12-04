'use client'

import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { deleteRow, upsertRow } from './data'
import {
  batchStatus, formatContainer, formatCurrency, formatDay, formatMovementTime, isLowStock, movementDetail, movementMeta, productStatus, toDateInput,
} from './format'
import type { Mutate } from './modals'
import type { Category, Movement, Product, ProductionBatch, Store, Tag } from './types'

type CommonProps = {
  products: Product[]
  movements: Movement[]
  productsById: Map<string, Product>
  storeNames: Map<string, string>
  categoryNames: Map<string, string>
}

type ProductActions = {
  onEdit?: (product: Product) => void
  onDelete?: (product: Product) => void
}

const plural = (count: number, singular: string, pluralForm: string) => `${count} ${count === 1 ? singular : pluralForm}`

const productName = (movement: Movement, productsById: Map<string, Product>) => productsById.get(movement.product_id)?.name ?? 'Producto eliminado'
const inventoryValue = (products: Product[]) => products.reduce((total, product) => total + product.stock * product.unit_price, 0)

/* Resumen ------------------------------------------------------------ */

export function Dashboard({ products, movements, productsById, storeNames, categoryNames, go }: CommonProps & { go: (section: 'Inventario' | 'Movimientos') => void }) {
  const lowStock = products.filter(isLowStock)
  const outOfStock = products.filter((product) => product.stock <= 0).length

  return (
    <>
      <section className="stats" aria-label="Resumen de inventario">
        <Stat label="Productos" value={String(products.length)} />
        <Stat label="Stock bajo" value={String(lowStock.length)} highlight={lowStock.length > 0} />
        <Stat label="Agotados" value={String(outOfStock)} highlight={outOfStock > 0} />
        <Stat label="Valor del inventario" value={formatCurrency(inventoryValue(products))} />
      </section>

      <div className="stack">
        <section className="panel">
          <PanelHeader title="Stock bajo" action={<button className="link-button" onClick={() => go('Inventario')}>Ver inventario</button>} />
          {lowStock.length ? (
            <ProductTable products={lowStock} storeNames={storeNames} categoryNames={categoryNames} />
          ) : (
            <Empty text="Todos los productos están por encima de su mínimo." />
          )}
        </section>

        <section className="panel">
          <PanelHeader title="Últimos movimientos" action={<button className="link-button" onClick={() => go('Movimientos')}>Ver todos</button>} />
          <MovementList movements={movements.slice(0, 6)} productsById={productsById} storeNames={storeNames} />
        </section>
      </div>
    </>
  )
}

function Stat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`stat ${highlight ? 'stat-highlight' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function PanelHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="panel-header">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>
}

/* Tablas y listas ---------------------------------------------------- */

function ProductTable({ products, storeNames, categoryNames, onEdit, onDelete }: { products: Product[]; storeNames: Map<string, string>; categoryNames: Map<string, string> } & ProductActions) {
  if (!products.length) return <Empty text="No hay productos que coincidan con la sucursal o la búsqueda." />
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Producto</th>
            <th>Sucursal</th>
            <th className="num">Existencias</th>
            <th className="num">Mínimo</th>
            <th className="num">Valor</th>
            <th>Estado</th>
            {onEdit && <th aria-label="Acciones" />}
          </tr>
        </thead>
        <tbody>
          {products.map((product) => {
            const status = productStatus(product)
            return (
              <tr key={product.id}>
                <td>
                  <strong>{product.name}</strong>
                  <span className="muted">{categoryNames.get(product.category_id ?? '') ?? 'Sin categoría'}</span>
                </td>
                <td>{storeNames.get(product.store_id) ?? '—'}</td>
                <td className="num">{product.stock}</td>
                <td className="num">{product.min_stock}</td>
                <td className="num">{formatCurrency(product.stock * product.unit_price)}</td>
                <td>
                  <span className={`badge badge-${status.tone}`}>{status.label}</span>
                </td>
                {onEdit && (
                  <td>
                    <div className="row-actions">
                      <button className="link-button" onClick={() => onEdit(product)}>
                        Editar
                      </button>
                      <button className="link-button" onClick={() => onDelete?.(product)}>
                        Eliminar
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function MovementList({ movements, productsById, storeNames }: Pick<CommonProps, 'movements' | 'productsById' | 'storeNames'>) {
  if (!movements.length) return <Empty text="Aún no hay movimientos registrados." />
  return (
    <ul className="movement-list">
      {movements.map((movement) => {
        const meta = movementMeta(movement.type)
        return (
          <li key={movement.id}>
            <span className={`quantity ${meta.direction}`}>
              {meta.direction === 'in' ? '+' : '−'}
              {movement.quantity}
            </span>
            <div>
              <strong>{meta.title}</strong>
              <span className="muted">{movementDetail(movement, productName(movement, productsById), storeNames.get(movement.store_id) ?? '—')}</span>
            </div>
            <div className="movement-meta">
              <time dateTime={movement.created_at}>{formatMovementTime(movement.created_at)}</time>
              {movement.created_by_email && <span className="muted">{movement.created_by_email}</span>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/* Inventario / Productos / Producción / Movimientos ------------------- */

export function ProductsView({ products, storeNames, categoryNames, title, onEdit, onDelete }: CommonProps & ProductActions & { title: string }) {
  return (
    <section className="panel">
      <PanelHeader title={title} subtitle={plural(products.length, 'producto', 'productos')} />
      <ProductTable products={products} storeNames={storeNames} categoryNames={categoryNames} onEdit={onEdit} onDelete={onDelete} />
    </section>
  )
}

export function MovementsView({ movements, productsById, storeNames }: CommonProps) {
  return (
    <section className="panel">
      <PanelHeader title="Historial" subtitle={plural(movements.length, 'movimiento', 'movimientos')} />
      <MovementList movements={movements} productsById={productsById} storeNames={storeNames} />
    </section>
  )
}

/* Producción --------------------------------------------------------- */

export function ProductionView({ batches, productsById, storeNames, onDelete }: {
  batches: ProductionBatch[]
  productsById: Map<string, Product>
  storeNames: Map<string, string>
  onDelete?: (batch: ProductionBatch) => void
}) {
  return (
    <section className="panel">
      <PanelHeader title="Lotes de producción" subtitle={plural(batches.length, 'lote', 'lotes')} />
      {batches.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Sucursal</th>
                <th>Cantidad</th>
                <th>Preparación</th>
                <th>Consumo</th>
                <th>Estado</th>
                {onDelete && <th aria-label="Acciones" />}
              </tr>
            </thead>
            <tbody>
              {batches.map((batch) => {
                const status = batchStatus(batch.consume_by)
                return (
                  <tr key={batch.id}>
                    <td>
                      <strong>{productsById.get(batch.product_id)?.name ?? 'Producto eliminado'}</strong>
                      {batch.created_by_email && <span className="muted">{batch.created_by_email}</span>}
                    </td>
                    <td>{storeNames.get(batch.store_id) ?? '—'}</td>
                    <td>{formatContainer(batch.quantity, batch.container)}</td>
                    <td>{formatDay(batch.prepared_on)}</td>
                    <td>{formatDay(batch.consume_by)}</td>
                    <td>
                      <span className={`badge badge-${status.tone}`}>{status.label}</span>
                    </td>
                    {onDelete && (
                      <td>
                        <div className="row-actions">
                          <button className="link-button" onClick={() => onDelete(batch)}>
                            Eliminar
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty text="Aún no hay producción registrada." />
      )}
    </section>
  )
}

/* Acceso restringido -------------------------------------------------- */

const BLOCKED_PHRASES = [
  'Neza no es Ciudad de México',
  '¡Ánimo! Ya me animé...',
  '¿Qué pedo, mi perro?',
  'Simón, carnal, ahorita caigo',
  'No manches, pinche hambre traigo',
  'Ya estuvo suave, mi chavo',
  '¿Qué transita por tus venas?',
  'No te me achicopales, mi rey',
  '¡A huevo, mi todo tibio!',
  'Se puso bien verga la situación',
  '¿Qué pachuca por Toluca?',
  'Ya rugiste, mi barrio',
  'No te hagas güey, que bien que sabes',
  '¡Cámara, mi valedor!',
  'Andas bien alucín, mi todo pendejo',
  'Está bien choncho el desmadre',
  '¡Sobres, perro!',
  "No traes ni pa' los chescos",
  'Te falta barrio, mi licenciado',
  '¿Qué show con ese hocico?',
  'Ya te la sabes, mi mai',
  'No me estés choreando',
  'Ando bien erizo, carnal',
  '¡Qué tranza con la banda!',
  'Se te botó la canica, padrino',
  'No te proyectes, mi ciela',
  'Está bien chacalón ese asunto',
  'Me vale tres hectáreas de verga',
  '¡Aguas, que te carga el payaso!',
  'Andas de hocicón y no aguantas un tiro',
  'Aquí puro barrio, nada de mamadas',
  '¡Ponte verga, que no estamos jugando!',
]

/** Pantalla para secciones reservadas al administrador. Cambia de frase cada vez que se monta. */
export function BlockedView() {
  const [phrase] = useState(() => BLOCKED_PHRASES[Math.floor(Math.random() * BLOCKED_PHRASES.length)])
  return (
    <section className="blocked" role="alert">
      <h2>Sabes que no puedes tocar esto</h2>
      <p>{phrase}</p>
    </section>
  )
}

/* Análisis ----------------------------------------------------------- */

const dayLabel = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })
const monthLabel = new Intl.DateTimeFormat('es-MX', { month: 'short', year: '2-digit' })

export function AnalyticsView({ movements, productsById, storeNames }: CommonProps) {
  const [startDate, setStartDate] = useState(() => {
    const date = new Date()
    date.setDate(date.getDate() - 6)
    return toDateInput(date)
  })
  const [endDate, setEndDate] = useState(() => toDateInput(new Date()))
  const validRange = Boolean(startDate && endDate && startDate <= endDate)

  const inRange = useMemo(() => {
    if (!validRange) return []
    const start = new Date(`${startDate}T00:00:00`).getTime()
    const end = new Date(`${endDate}T23:59:59.999`).getTime()
    return movements.filter((movement) => {
      const time = new Date(movement.created_at).getTime()
      return time >= start && time <= end
    })
  }, [movements, startDate, endDate, validRange])

  const { buckets, byMonth } = useMemo(() => {
    if (!validRange) return { buckets: [], byMonth: false }
    const start = new Date(`${startDate}T00:00:00`)
    const end = new Date(`${endDate}T00:00:00`)
    const monthly = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1 > 31
    const keyOf = (date: Date) => (monthly ? `${date.getFullYear()}-${date.getMonth()}` : toDateInput(date))
    const result: { key: string; label: string; in: number; out: number }[] = []
    const cursor = new Date(start)
    if (monthly) cursor.setDate(1)
    while (cursor <= end) {
      result.push({ key: keyOf(cursor), label: (monthly ? monthLabel : dayLabel).format(cursor), in: 0, out: 0 })
      if (monthly) cursor.setMonth(cursor.getMonth() + 1)
      else cursor.setDate(cursor.getDate() + 1)
    }
    const index = new Map(result.map((bucket, i) => [bucket.key, i]))
    for (const movement of inRange) {
      const i = index.get(keyOf(new Date(movement.created_at)))
      if (i === undefined) continue
      result[i][movementMeta(movement.type).direction] += movement.quantity
    }
    return { buckets: result, byMonth: monthly }
  }, [inRange, startDate, endDate, validRange])

  const unitsIn = buckets.reduce((total, bucket) => total + bucket.in, 0)
  const unitsOut = buckets.reduce((total, bucket) => total + bucket.out, 0)
  const max = Math.max(1, ...buckets.map((bucket) => Math.max(bucket.in, bucket.out)))

  return (
    <>
      <div className="date-range">
        <label>
          Desde
          <input type="date" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <label>
          Hasta
          <input type="date" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} />
        </label>
      </div>

      {!validRange ? (
        <Empty text="Selecciona un rango de fechas válido." />
      ) : (
        <>
          <section className="stats" aria-label="Resumen del periodo">
            <Stat label="Movimientos" value={String(inRange.length)} />
            <Stat label="Unidades de entrada" value={String(unitsIn)} />
            <Stat label="Unidades de salida" value={String(unitsOut)} />
          </section>

          <section className="panel">
            <PanelHeader
              title={byMonth ? 'Unidades por mes' : 'Unidades por día'}
              action={
                <span className="legend">
                  <i className="in" /> Entradas <i className="out" /> Salidas
                </span>
              }
            />
            <div className="bar-chart" role="img" aria-label={`Entradas y salidas: ${unitsIn} unidades de entrada y ${unitsOut} de salida en el periodo`}>
              {buckets.map((bucket) => (
                <div className="bar-group" key={bucket.key} title={`${bucket.label}: +${bucket.in} / −${bucket.out}`}>
                  <div className="bars">
                    {bucket.in > 0 && <i className="in" style={{ height: `${(bucket.in / max) * 100}%` }} />}
                    {bucket.out > 0 && <i className="out" style={{ height: `${(bucket.out / max) * 100}%` }} />}
                  </div>
                  <small>{bucket.label}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <PanelHeader title="Movimientos del periodo" />
            <MovementList movements={inRange} productsById={productsById} storeNames={storeNames} />
          </section>
        </>
      )}
    </>
  )
}

/* Configuración ------------------------------------------------------ */

function EditableList<T extends { id: string; name: string }>({
  title, description, inputLabel, placeholder, items, normalize, onSave, onDelete,
}: {
  title: string
  description: string
  inputLabel: string
  placeholder: string
  items: T[]
  normalize: (value: string) => string
  onSave: (name: string, id: string | null) => Promise<string | null>
  onDelete: (item: T) => void
}) {
  const [value, setValue] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const cancel = () => {
    setEditing(null)
    setValue('')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const name = normalize(value)
    if (!name) return
    if (!(await onSave(name, editing))) cancel()
  }

  return (
    <section className="panel">
      <PanelHeader title={title} subtitle={description} />
      <form className="inline-form" onSubmit={submit}>
        <label>
          {editing ? `Editar ${inputLabel.toLowerCase()}` : `Nueva ${inputLabel.toLowerCase()}`}
          <input value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} required />
        </label>
        <button className="button" type="submit">
          {editing ? 'Guardar' : 'Añadir'}
        </button>
        {editing && (
          <button className="button button-secondary" type="button" onClick={cancel}>
            Cancelar
          </button>
        )}
      </form>
      {items.length ? (
        <ul className="simple-list">
          {items.map((item) => (
            <li key={item.id}>
              <span>{item.name}</span>
              <span className="row-actions">
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setEditing(item.id)
                    setValue(item.name)
                  }}
                >
                  Editar
                </button>
                <button type="button" className="link-button" onClick={() => onDelete(item)}>
                  Eliminar
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty text="Aún no hay registros." />
      )}
    </section>
  )
}

function CategoriesSettings({ categories, supabase, mutate }: { categories: Category[]; supabase: SupabaseClient; mutate: Mutate }) {
  const [name, setName] = useState('')
  const [isProduction, setIsProduction] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const reset = () => {
    setEditing(null)
    setName('')
    setIsProduction(false)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const value = name.trim().replace(/\s+/g, ' ')
    if (!value) return
    if (!(await mutate(() => upsertRow(supabase, 'categories', { name: value, is_production: isProduction }, editing)))) reset()
  }

  return (
    <section className="panel">
      <PanelHeader title="Categorías" subtitle="Agrupan los productos. Las de producción aparecen en la sección Producción." />
      <form className="inline-form" onSubmit={submit}>
        <label>
          {editing ? 'Editar categoría' : 'Nueva categoría'}
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Bebidas" required />
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={isProduction} onChange={(event) => setIsProduction(event.target.checked)} />
          De producción
        </label>
        <button className="button" type="submit">
          {editing ? 'Guardar' : 'Añadir'}
        </button>
        {editing && (
          <button className="button button-secondary" type="button" onClick={reset}>
            Cancelar
          </button>
        )}
      </form>
      {categories.length ? (
        <ul className="simple-list">
          {categories.map((category) => (
            <li key={category.id}>
              <span>
                {category.name}
                {category.is_production && <span className="muted">De producción</span>}
              </span>
              <span className="row-actions">
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setEditing(category.id)
                    setName(category.name)
                    setIsProduction(category.is_production)
                  }}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    if (window.confirm(`¿Eliminar la categoría ${category.name}?`)) void mutate(() => deleteRow(supabase, 'categories', category.id))
                  }}
                >
                  Eliminar
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty text="Aún no hay categorías. Crea al menos una para poder añadir productos." />
      )}
    </section>
  )
}

export function SettingsView({ stores, tags, categories, supabase, mutate }: { stores: Store[]; tags: Tag[]; categories: Category[]; supabase: SupabaseClient; mutate: Mutate }) {
  return (
    <div className="two-columns">
      <CategoriesSettings categories={categories} supabase={supabase} mutate={mutate} />
      <EditableList
        title="Sucursales"
        description="Ubicaciones disponibles para productos y movimientos."
        inputLabel="Sucursal"
        placeholder="Ej. Centro"
        items={stores}
        normalize={(value) => value.trim().replace(/\s+/g, ' ')}
        onSave={(name, id) => mutate(() => upsertRow(supabase, 'stores', { name }, id))}
        onDelete={(store) => {
          if (window.confirm(`¿Eliminar la sucursal ${store.name}?`)) void mutate(() => deleteRow(supabase, 'stores', store.id))
        }}
      />
      <EditableList
        title="Etiquetas"
        description="Clasifican los movimientos. Los movimientos anteriores conservan su etiqueta."
        inputLabel="Etiqueta"
        placeholder="Ej. merma"
        items={tags}
        normalize={(value) => {
          const name = value.trim().replace(/^@+/, '').replace(/[\s@]+/g, '-').toLowerCase()
          return name ? `@${name}` : ''
        }}
        onSave={(name, id) => mutate(() => upsertRow(supabase, 'tags', { name }, id))}
        onDelete={(tag) => {
          if (window.confirm(`¿Eliminar ${tag.name}? Dejará de aparecer en nuevos movimientos.`)) void mutate(() => deleteRow(supabase, 'tags', tag.id))
        }}
      />
    </div>
  )
}
