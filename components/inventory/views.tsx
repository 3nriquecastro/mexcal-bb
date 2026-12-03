'use client'

import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, BarChart3, CalendarDays, ClipboardList, Factory, Package,
  Plus, Settings, SlidersHorizontal, Store as StoreIcon, Tags,
} from 'lucide-react'
import { deleteRow, upsertRow } from './data'
import {
  formatCurrency, formatMovementTime, initials, isLowStock, movementDetail, movementMeta, productStatus, toDateInput,
} from './format'
import type { Mutate } from './modals'
import type { Movement, Product, Store, Tag } from './types'

type CommonProps = {
  products: Product[]
  movements: Movement[]
  productsById: Map<string, Product>
  storeNames: Map<string, string>
}

const productLabel = (movement: Movement, productsById: Map<string, Product>) => productsById.get(movement.product_id)?.name ?? 'Producto eliminado'
const inventoryValue = (products: Product[]) => products.reduce((total, product) => total + product.stock * product.unit_price, 0)

/* ------------------------------------------------------------------ */
/* Resumen                                                              */
/* ------------------------------------------------------------------ */

export function Dashboard({ products, movements, productsById, storeNames, go, storeCount }: CommonProps & { go: (label: string) => void; storeCount: number }) {
  const alerts = products.filter(isLowStock).length
  const priority = [...products].sort((a, b) => Number(isLowStock(b)) - Number(isLowStock(a)) || a.stock - a.min_stock - (b.stock - b.min_stock)).slice(0, 6)

  return (
    <>
      <section className="stats-grid" aria-label="Resumen de inventario">
        <StatCard icon={<Package />} label="Productos en inventario" value={String(products.length)} change="Catálogo activo" note="productos visibles" tone="olive" />
        <StatCard icon={<AlertTriangle />} label="Alertas de stock" value={String(alerts)} change={alerts ? 'Requieren atención' : 'Todo en orden'} note="productos por debajo del mínimo" tone="amber" alert={alerts > 0} />
        <StatCard icon={<BarChart3 />} label="Valor del inventario" value={formatCurrency(inventoryValue(products))} change="Existencias × precio" note="se actualiza con cada movimiento" tone="copper" />
        <StatCard icon={<StoreIcon />} label="Sucursales" value={String(storeCount)} change="Configuradas" note="registradas en el sistema" tone="blue" />
      </section>
      <div className="dashboard-grid">
        <section className="panel inventory-panel">
          <div className="panel-header">
            <div>
              <h2>Inventario actual</h2>
              <p>Productos con alertas primero</p>
            </div>
            <button className="text-button" onClick={() => go('Inventario')}>
              Ver inventario completo <ArrowUpRight />
            </button>
          </div>
          <ProductTable products={priority} storeNames={storeNames} />
        </section>
        <MovementPanel movements={movements} productsById={productsById} storeNames={storeNames} go={go} />
      </div>
      <section className="insight-banner">
        <div className="insight-icon">
          <AlertTriangle />
        </div>
        <div>
          <strong>{alerts ? `Hay ${alerts} productos que necesitan tu atención` : 'No hay productos con stock bajo'}</strong>
          <p>{alerts ? 'Revisa los productos por debajo del mínimo establecido.' : 'El inventario se encuentra por encima de sus mínimos.'}</p>
        </div>
        <button className="outline-button" onClick={() => go('Inventario')}>
          Revisar inventario <ArrowUpRight />
        </button>
      </section>
    </>
  )
}

function StatCard({ icon, label, value, change, note, tone, alert = false }: { icon: ReactNode; label: string; value: string; change: string; note: string; tone: string; alert?: boolean }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className={`stat-change ${alert ? 'warning' : ''}`}>
        {!alert && <ArrowUpRight />}
        {change}
      </div>
      <div className="stat-note">{note}</div>
    </div>
  )
}

function ProductTable({ products, storeNames, onEdit, onDelete }: { products: Product[]; storeNames: Map<string, string>; onEdit?: (product: Product) => void; onDelete?: (product: Product) => void }) {
  if (!products.length) {
    return (
      <div className="empty-state">
        <Package />
        <strong>No hay productos</strong>
        <span>No hay productos que coincidan con la sucursal o la búsqueda.</span>
      </div>
    )
  }
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Producto</th>
            <th>Existencias</th>
            <th>Valor total</th>
            <th>Estado</th>
            {onEdit && <th>Acciones</th>}
          </tr>
        </thead>
        <tbody>
          {products.map((product) => {
            const status = productStatus(product)
            return (
              <tr key={product.id}>
                <td>
                  <div className="product-cell">
                    <div className={`product-icon ${status.tone}`}>
                      <Package />
                    </div>
                    <div>
                      <strong>{product.name}</strong>
                      <span>
                        {product.sku} · {product.category}
                      </span>
                    </div>
                  </div>
                </td>
                <td>
                  <strong>
                    {product.stock} <small>uds.</small>
                  </strong>
                  <span className="store-text">
                    {storeNames.get(product.store_id) ?? '—'} · mín. {product.min_stock}
                  </span>
                </td>
                <td className="value-cell">{formatCurrency(product.stock * product.unit_price)}</td>
                <td>
                  <span className={`status ${status.tone}`}>
                    <i />
                    {status.label}
                  </span>
                </td>
                {onEdit && (
                  <td>
                    <div className="table-actions">
                      <button className="text-button" onClick={() => onEdit(product)}>
                        Editar
                      </button>
                      <button className="text-button danger-text" onClick={() => onDelete?.(product)}>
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

function MovementRow({ movement, productsById, storeNames }: { movement: Movement; productsById: Map<string, Product>; storeNames: Map<string, string> }) {
  const meta = movementMeta(movement.type)
  const author = movement.created_by_email ?? ''
  return (
    <div className="movement">
      <div className={`movement-icon ${meta.direction}`}>{meta.direction === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</div>
      <div className="movement-info">
        <strong>{meta.title}</strong>
        <span>{movementDetail(movement, productLabel(movement, productsById), storeNames.get(movement.store_id) ?? '—')}</span>
        <small>{formatMovementTime(movement.created_at)}</small>
      </div>
      {author && (
        <div className="movement-user" title={author}>
          {initials(author)}
        </div>
      )}
    </div>
  )
}

function EmptyMovements() {
  return (
    <div className="empty-state">
      <ClipboardList />
      <strong>Sin movimientos</strong>
      <span>Los movimientos registrados aparecerán aquí.</span>
    </div>
  )
}

function MovementPanel({ movements, productsById, storeNames, go }: Omit<CommonProps, 'products'> & { go: (label: string) => void }) {
  const [filter, setFilter] = useState<'all' | 'in' | 'out'>('all')
  const visible = movements.filter((movement) => filter === 'all' || movementMeta(movement.type).direction === filter)
  const next = filter === 'all' ? 'in' : filter === 'in' ? 'out' : 'all'
  const label = filter === 'all' ? 'Mostrando todo' : filter === 'in' ? 'Mostrando entradas' : 'Mostrando salidas'
  return (
    <section className="panel movement-panel">
      <div className="panel-header">
        <div>
          <h2>Actividad reciente</h2>
          <p>{label}</p>
        </div>
        <button className="icon-button" onClick={() => setFilter(next)} aria-label={`Filtro: ${label}. Cambiar filtro`} title={label}>
          <SlidersHorizontal />
        </button>
      </div>
      <div className="movement-list">
        {visible.length ? visible.slice(0, 4).map((movement) => <MovementRow key={movement.id} movement={movement} productsById={productsById} storeNames={storeNames} />) : <EmptyMovements />}
      </div>
      <button className="full-link" onClick={() => go('Movimientos')}>
        Ver todos los movimientos <ArrowUpRight />
      </button>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Inventario / Productos / Producción / Movimientos                    */
/* ------------------------------------------------------------------ */

export function InventoryView({ products, storeNames, title, onPrimary, primaryLabel, onEdit, onDelete }: CommonProps & { title: string; onPrimary: () => void; primaryLabel: string; onEdit?: (product: Product) => void; onDelete?: (product: Product) => void }) {
  return (
    <section className="panel inventory-panel">
      <div className="panel-header">
        <div>
          <h2>{title}</h2>
          <p>{products.length} productos visibles.</p>
        </div>
        <button className="primary-button" onClick={onPrimary}>
          <Plus /> {primaryLabel}
        </button>
      </div>
      <ProductTable products={products} storeNames={storeNames} onEdit={onEdit} onDelete={onDelete} />
    </section>
  )
}

/** Vista de Producción. Sin `onAddProduct` (operador) es de solo lectura. */
export function ProductionView({ products, storeNames, onAddProduct, onEdit, onDelete }: CommonProps & { onAddProduct?: () => void; onEdit?: (product: Product) => void; onDelete?: (product: Product) => void }) {
  return (
    <section className="panel inventory-panel production-panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">CATÁLOGO DE PRODUCCIÓN</p>
          <h2>Productos de producción</h2>
          <p>Productos elaborados en la categoría Producción. Registra lo producido con un movimiento de tipo Producción.</p>
        </div>
        {onAddProduct && (
          <button className="primary-button" onClick={onAddProduct}>
            <Plus /> Añadir producto
          </button>
        )}
      </div>
      {products.length ? (
        <ProductTable products={products} storeNames={storeNames} onEdit={onEdit} onDelete={onDelete} />
      ) : (
        <div className="empty-state">
          <Factory />
          <strong>No hay productos de producción</strong>
          <span>{onAddProduct ? 'Añade un producto desde aquí o clasifícalo como Producción en Productos.' : 'El administrador puede darlos de alta en Productos.'}</span>
          {onAddProduct && (
            <button className="outline-button" onClick={onAddProduct}>
              Crear producto de producción
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export function MovementsView({ movements, productsById, storeNames, onAdd }: CommonProps & { onAdd: () => void }) {
  return (
    <section className="panel movement-panel wide-panel">
      <div className="panel-header">
        <div>
          <h2>Movimientos</h2>
          <p>{movements.length} movimientos registrados.</p>
        </div>
        <button className="primary-button" onClick={onAdd}>
          <Plus /> Registrar
        </button>
      </div>
      <div className="movement-list">
        {movements.length ? movements.map((movement) => <MovementRow key={movement.id} movement={movement} productsById={productsById} storeNames={storeNames} />) : <EmptyMovements />}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Análisis                                                             */
/* ------------------------------------------------------------------ */

const dayLabel = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })
const monthLabel = new Intl.DateTimeFormat('es-MX', { month: 'short', year: '2-digit' })

export function AnalyticsView({ products, movements, productsById, storeNames, storeLabel }: CommonProps & { storeLabel: string }) {
  const today = new Date()
  const weekAgo = new Date()
  weekAgo.setDate(today.getDate() - 6)
  const [startDate, setStartDate] = useState(toDateInput(weekAgo))
  const [endDate, setEndDate] = useState(toDateInput(today))

  const inRange = useMemo(() => {
    const start = new Date(`${startDate}T00:00:00`).getTime()
    const end = new Date(`${endDate}T23:59:59.999`).getTime()
    return movements.filter((movement) => {
      const time = new Date(movement.created_at).getTime()
      return time >= start && time <= end
    })
  }, [movements, startDate, endDate])

  const buckets = useMemo(() => {
    const start = new Date(`${startDate}T00:00:00`)
    const end = new Date(`${endDate}T00:00:00`)
    const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
    const byMonth = days > 31
    const result: { key: string; label: string; value: number }[] = []
    const cursor = new Date(start)
    if (byMonth) cursor.setDate(1)
    while (cursor <= end) {
      const key = byMonth ? `${cursor.getFullYear()}-${cursor.getMonth()}` : toDateInput(cursor)
      result.push({ key, label: byMonth ? monthLabel.format(cursor) : dayLabel.format(cursor), value: 0 })
      if (byMonth) cursor.setMonth(cursor.getMonth() + 1)
      else cursor.setDate(cursor.getDate() + 1)
    }
    const index = new Map(result.map((bucket, i) => [bucket.key, i]))
    for (const movement of inRange) {
      const date = new Date(movement.created_at)
      const key = byMonth ? `${date.getFullYear()}-${date.getMonth()}` : toDateInput(date)
      const i = index.get(key)
      if (i !== undefined) result[i].value += movement.quantity
    }
    return result
  }, [inRange, startDate, endDate])

  const entries = inRange.filter((movement) => movementMeta(movement.type).direction === 'in').length
  const exits = inRange.length - entries
  const units = inRange.reduce((total, movement) => total + movement.quantity, 0)
  const alerts = products.filter(isLowStock).length
  const max = Math.max(1, ...buckets.map((bucket) => bucket.value))
  const validRange = startDate && endDate && startDate <= endDate

  return (
    <section className="analytics-page">
      <div className="analytics-intro">
        <div>
          <p className="eyebrow">LECTURA OPERATIVA</p>
          <h2>Temporalidades y movimientos</h2>
          <p>Analiza el ritmo del inventario, las entradas y salidas del periodo seleccionado.</p>
        </div>
        <div className="period-controls">
          <span className="calendar-label">
            <CalendarDays /> Seleccionar periodo
          </span>
          <div className="date-range">
            <label>
              Desde
              <input type="date" aria-label="Fecha inicial" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} />
            </label>
            <span>—</span>
            <label>
              Hasta
              <input type="date" aria-label="Fecha final" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} />
            </label>
          </div>
          <span className="period-pill">
            {startDate} → {endDate} · {storeLabel}
          </span>
        </div>
      </div>
      {!validRange ? (
        <section className="panel empty-panel">
          <p>Selecciona un rango de fechas válido.</p>
        </section>
      ) : (
        <>
          <div className="analytics-stats">
            <div>
              <span>Movimientos</span>
              <strong>{inRange.length}</strong>
              <small>en el periodo</small>
            </div>
            <div>
              <span>Unidades movidas</span>
              <strong>{units}</strong>
              <small>en el periodo</small>
            </div>
            <div>
              <span>Entradas / salidas</span>
              <strong>
                {entries} / {exits}
              </strong>
              <small>operaciones</small>
            </div>
            <div>
              <span>Alertas actuales</span>
              <strong>{alerts}</strong>
              <small>por debajo del mínimo</small>
            </div>
          </div>
          <div className="analytics-grid">
            <section className="panel analytics-chart">
              <div className="panel-header">
                <div>
                  <h3>Unidades movidas</h3>
                  <p>{buckets.length > 31 || buckets[0]?.key.length !== 10 ? 'Por mes' : 'Por día'}</p>
                </div>
                <span className="chart-legend">
                  <i /> Unidades
                </span>
              </div>
              <div className="bar-chart" aria-label="Unidades movidas por periodo">
                {buckets.map((bucket) => (
                  <div className="bar-column" key={bucket.key}>
                    <span className="bar-value">{bucket.value}</span>
                    <div className="bar-track">
                      <i style={{ height: `${bucket.value ? Math.max(4, (bucket.value / max) * 100) : 0}%` }} />
                    </div>
                    <small>{bucket.label}</small>
                  </div>
                ))}
              </div>
            </section>
            <section className="panel analysis-breakdown">
              <div className="panel-header">
                <div>
                  <h3>Lectura rápida</h3>
                  <p>Indicadores para tomar acción</p>
                </div>
              </div>
              <div className="breakdown-row">
                <span className="breakdown-icon in">
                  <ArrowDownLeft />
                </span>
                <div>
                  <strong>Entradas</strong>
                  <small>Recepciones y producción</small>
                </div>
                <b>{entries}</b>
              </div>
              <div className="breakdown-row">
                <span className="breakdown-icon out">
                  <ArrowUpRight />
                </span>
                <div>
                  <strong>Salidas</strong>
                  <small>Despachos y ajustes</small>
                </div>
                <b>{exits}</b>
              </div>
              <div className="analysis-callout">
                <AlertTriangle />
                <span>{alerts ? `${alerts} productos requieren revisión por stock bajo.` : 'El inventario está dentro de los mínimos.'}</span>
              </div>
            </section>
          </div>
          <section className="panel temporal-table">
            <div className="panel-header">
              <div>
                <h3>Operaciones del periodo</h3>
                <p>Detalle de las operaciones que alimentan este análisis.</p>
              </div>
            </div>
            <div className="analysis-movement-list">
              {inRange.length ? (
                inRange.slice(0, 10).map((movement) => {
                  const meta = movementMeta(movement.type)
                  return (
                    <div className="analysis-movement" key={movement.id}>
                      <span className={`movement-icon ${meta.direction}`}>{meta.direction === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
                      <div>
                        <strong>{meta.title}</strong>
                        <p>{movementDetail(movement, productLabel(movement, productsById), storeNames.get(movement.store_id) ?? '—')}</p>
                      </div>
                      <time dateTime={movement.created_at}>{formatMovementTime(movement.created_at)}</time>
                    </div>
                  )
                })
              ) : (
                <EmptyMovements />
              )}
            </div>
          </section>
        </>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Configuración: sucursales y etiquetas                                */
/* ------------------------------------------------------------------ */

function EditableList<T extends { id: string; name: string }>({
  title, description, icon, inputLabel, placeholder, addLabel, items, note, normalize, onSave, onDelete,
}: {
  title: string
  description: string
  icon: ReactNode
  inputLabel: string
  placeholder: string
  addLabel: string
  items: T[]
  note: string
  normalize: (value: string) => string
  onSave: (name: string, id: string | null) => Promise<string | null>
  onDelete: (item: T) => void
}) {
  const [value, setValue] = useState('')
  const [editing, setEditing] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const name = normalize(value)
    if (!name) return
    const failure = await onSave(name, editing)
    if (!failure) {
      setValue('')
      setEditing(null)
    }
  }

  return (
    <div className="settings-block">
      <div className="settings-block-heading">
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        {icon}
      </div>
      <form className="user-create-form" onSubmit={submit}>
        <label>
          {editing ? `Editar ${inputLabel.toLowerCase()}` : `Nueva ${inputLabel.toLowerCase()}`}
          <input aria-label={inputLabel} value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} required />
        </label>
        <button className="primary-button" type="submit">
          <Plus /> {editing ? 'Guardar' : addLabel}
        </button>
        {editing && (
          <button
            className="outline-button"
            type="button"
            onClick={() => {
              setEditing(null)
              setValue('')
            }}
          >
            Cancelar
          </button>
        )}
      </form>
      <div className="settings-list">
        {items.map((item) => (
          <div className="setting-row" key={item.id}>
            <strong>{item.name}</strong>
            <span>{note}</span>
            <div className="setting-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setEditing(item.id)
                  setValue(item.name)
                }}
              >
                Editar
              </button>
              <button type="button" className="text-button danger-text" onClick={() => onDelete(item)}>
                Eliminar
              </button>
            </div>
          </div>
        ))}
        {!items.length && <p className="heading-subtitle">Aún no hay registros.</p>}
      </div>
    </div>
  )
}

export function SettingsView({ stores, tags, supabase, mutate }: { stores: Store[]; tags: Tag[]; supabase: SupabaseClient; mutate: Mutate }) {
  return (
    <section className="settings-layout">
      <div className="panel settings-panel settings-card">
        <div className="panel-header">
          <div>
            <h2>Configuración operativa</h2>
            <p>Administra las opciones que aparecen en los formularios y filtros.</p>
          </div>
          <Settings />
        </div>
        <EditableList
          title="Sucursales"
          description="Define las ubicaciones disponibles para existencias y movimientos."
          icon={<StoreIcon />}
          inputLabel="Sucursal"
          placeholder="Ej. Polanco"
          addLabel="Añadir sucursal"
          items={stores}
          note="Disponible para inventario y movimientos"
          normalize={(value) => value.trim().replace(/\s+/g, ' ')}
          onSave={(name, id) => mutate(() => upsertRow(supabase, 'stores', { name }, id))}
          onDelete={(store) => {
            if (window.confirm(`¿Eliminar la sucursal ${store.name}?`)) void mutate(() => deleteRow(supabase, 'stores', store.id))
          }}
        />
        <EditableList
          title="Etiquetas de movimientos"
          description="Clasifica operaciones. Los movimientos anteriores conservan la etiqueta con la que se registraron."
          icon={<Tags />}
          inputLabel="Etiqueta"
          placeholder="Ej. inventario-ciclico"
          addLabel="Añadir etiqueta"
          items={tags}
          note="Disponible en movimientos"
          normalize={(value) => {
            const name = value.trim().replace(/^@+/, '').replace(/\s+/g, '-').toLowerCase()
            return name ? `@${name}` : ''
          }}
          onSave={(name, id) => mutate(() => upsertRow(supabase, 'tags', { name }, id))}
          onDelete={(tag) => {
            if (window.confirm(`¿Eliminar ${tag.name}? Dejará de aparecer en nuevos movimientos.`)) void mutate(() => deleteRow(supabase, 'tags', tag.id))
          }}
        />
      </div>
    </section>
  )
}
