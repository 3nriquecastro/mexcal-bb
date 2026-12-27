'use client'

import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, ArrowLeftRight, Boxes, ChefHat, CircleCheck, CirclePause, CircleX, Power, PowerOff, Inbox, Lock, PackageX, Pencil, Plus, Save, Store as StoreIcon,
  Trash2, TriangleAlert, Wallet, Layers, X, BarChart3, Gauge, KeyRound, LineChart, Scale, TrendingDown, type LucideIcon,
} from 'lucide-react'
import { deleteRow, saveEmployee, upsertRow } from './data'
import {
  batchStatus, formatContainer, formatCompactCurrency, formatCurrency, formatDay, formatShortDay, formatMovementTime, isLowStock, movementDetail, movementMeta, productStatus, signedBy, toDateInput,
} from './format'
import type { Mutate } from './modals'
import { MOVEMENT_TYPES, type Category, type Employee, type Movement, type Product, type ProductionBatch, type StockFilter, type Store } from './types'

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
  onToggleActive?: (product: Product) => void
}

const plural = (count: number, singular: string, pluralForm: string) => `${count} ${count === 1 ? singular : pluralForm}`

const productName = (movement: Movement, productsById: Map<string, Product>) => productsById.get(movement.product_id)?.name ?? 'Producto eliminado'
const inventoryValue = (products: Product[]) => products.reduce((total, product) => total + product.stock * product.unit_price, 0)

/* Resumen ------------------------------------------------------------ */

export function Dashboard({ products, movements, productsById, storeNames, categoryNames, go, openInventory }: CommonProps & {
  go: (section: 'Inventario' | 'Movimientos') => void
  /** Abre Inventario con el filtro de existencias de la tarjeta tocada. */
  openInventory: (filter: StockFilter) => void
}) {
  // Por reponer: debajo del mínimo (incluye agotados). Cada tarjeta cuenta lo mismo que muestra su filtro.
  const lowStock = products.filter(isLowStock)
  const lowOnly = products.filter((product) => productStatus(product).tone === 'low').length
  const outOfStock = products.filter((product) => productStatus(product).tone === 'out').length

  return (
    <>
      <section className="stats" aria-label="Resumen de inventario">
        <Stat icon={Boxes} label="Productos" value={String(products.length)} onClick={() => openInventory('all')} />
        <Stat icon={TriangleAlert} label="Stock bajo" short="Bajo" value={String(lowOnly)} tone={lowOnly > 0 ? 'low' : 'ok'} onClick={() => openInventory('low')} />
        <Stat icon={PackageX} label="Agotados" value={String(outOfStock)} tone={outOfStock > 0 ? 'out' : 'ok'} onClick={() => openInventory('out')} />
        <Stat icon={Wallet} label="Valor del inventario" short="Valor" value={formatCurrency(inventoryValue(products))} shortValue={formatCompactCurrency(inventoryValue(products))} />
      </section>

      <div className="stack">
        <section className="panel">
          <PanelHeader icon={TriangleAlert} title="Por reponer" subtitle="Debajo del mínimo" action={<LinkAction label="Ver inventario" onClick={() => go('Inventario')} />} />
          {lowStock.length ? (
            <ProductTable products={lowStock} storeNames={storeNames} categoryNames={categoryNames} />
          ) : (
            <Empty text="Todos los productos están por encima de su mínimo." />
          )}
        </section>

        <section className="panel">
          <PanelHeader icon={ArrowLeftRight} title="Últimos movimientos" action={<LinkAction label="Ver todos" onClick={() => go('Movimientos')} />} />
          <MovementList movements={movements.slice(0, 6)} productsById={productsById} storeNames={storeNames} />
        </section>
      </div>
    </>
  )
}

function Stat({ icon: Icon, label, short, value, shortValue, tone, onClick }: {
  icon: LucideIcon
  label: string
  /** Versiones cortas para el celular. */
  short?: string
  value: string
  shortValue?: string
  tone?: 'ok' | 'low' | 'out'
  onClick?: () => void
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={`stat ${tone ? `stat-${tone}` : ''}`} onClick={onClick} {...(onClick ? { type: 'button' as const } : {})}>
      <Icon aria-hidden className="stat-icon" />
      <span className="stat-label">
        <Responsive full={label} short={short} />
      </span>
      <strong>
        <Responsive full={value} short={shortValue} />
      </strong>
    </Tag>
  )
}

function PanelHeader({ icon: Icon, title, subtitle, action }: { icon?: LucideIcon; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="panel-header">
      <div>
        <h2>
          {Icon && <Icon aria-hidden size={18} />}
          {title}
        </h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

/** Texto completo en pantallas grandes y versión corta en el celular. */
function Responsive({ full, short }: { full: string; short?: string }) {
  if (!short || short === full) return <>{full}</>
  return (
    <>
      <span className="label-full">{full}</span>
      <span className="label-short" aria-hidden>
        {short}
      </span>
    </>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <p className="empty">
      <Inbox aria-hidden size={28} />
      <span>{text}</span>
    </p>
  )
}

function LinkAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="link-action" onClick={onClick}>
      {label}
      <ArrowRight aria-hidden size={16} />
    </button>
  )
}

/** Botón de solo ícono con nombre accesible y descripción al pasar el cursor. */
function IconAction({ icon: Icon, label, onClick, className }: { icon: LucideIcon; label: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" className={`icon-button ${className ?? ''}`} onClick={onClick} aria-label={label} title={label}>
      <Icon aria-hidden size={18} />
    </button>
  )
}

const STATUS_ICONS: Record<string, LucideIcon> = { ok: CircleCheck, low: TriangleAlert, out: CircleX, off: CirclePause }

/** En el celular muestra solo el ícono (o el texto corto, si lo hay); el texto completo queda como descripción. */
function StatusBadge({ tone, label, short }: { tone: string; label: string; short?: string }) {
  const Icon = STATUS_ICONS[tone] ?? CircleCheck
  return (
    <span className={`badge badge-${tone} ${short ? '' : 'badge-compact'}`} title={label}>
      <Icon aria-hidden size={13} />
      <span className="badge-text">
        <Responsive full={label} short={short} />
      </span>
    </span>
  )
}

/* Tablas y listas ---------------------------------------------------- */

function ProductTable({ products, storeNames, categoryNames, onEdit, onDelete, onToggleActive }: { products: Product[]; storeNames: Map<string, string>; categoryNames: Map<string, string> } & ProductActions) {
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
              <tr key={product.id} className={product.active ? undefined : 'is-inactive'}>
                <td className="c-main">
                  <strong>{product.name}</strong>
                  <span className="muted">
                    {categoryNames.get(product.category_id ?? '') ?? 'Sin categoría'}
                    <span className="m-only"> · {formatCurrency(product.stock * product.unit_price)}</span>
                  </span>
                </td>
                <td className="c-store">{storeNames.get(product.store_id) ?? '—'}</td>
                <td className={`num c-stock stock-${status.tone}`}>
                  {product.stock}
                  <small className="m-only">mín {product.min_stock}</small>
                </td>
                <td className="num d-only">{product.min_stock}</td>
                <td className="num d-only">{formatCurrency(product.stock * product.unit_price)}</td>
                <td className="c-status">
                  <StatusBadge tone={status.tone} label={status.label} />
                </td>
                {onEdit && (
                  <td className="c-actions">
                    <div className="row-actions">
                      {onToggleActive && (
                        <IconAction
                          icon={product.active ? PowerOff : Power}
                          label={product.active ? `Desactivar ${product.name} (fuera de temporada)` : `Activar ${product.name}`}
                          onClick={() => onToggleActive(product)}
                          // En el celular se cambia desde Editar (casilla "Activo") para no apretar la fila.
                          className="d-only-action"
                        />
                      )}
                      <IconAction icon={Pencil} label={`Editar ${product.name}`} onClick={() => onEdit(product)} />
                      <IconAction icon={Trash2} label={`Eliminar ${product.name}`} onClick={() => onDelete?.(product)} />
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
              {meta.direction === 'in' ? <ArrowDownLeft aria-hidden size={16} /> : <ArrowUpRight aria-hidden size={16} />}
              {meta.direction === 'in' ? '+' : '−'}
              {movement.quantity}
            </span>
            <div className="movement-body">
              <strong>
                <span className="d-only">{meta.title}</span>
                <span className="m-only">{productName(movement, productsById)}</span>
              </strong>
              <span className="muted d-only">{movementDetail(movement, productName(movement, productsById), storeNames.get(movement.store_id) ?? '—')}</span>
              <span className="muted m-only">
                {[meta.label, storeNames.get(movement.store_id), movement.comment, signedBy(movement) ?? movement.created_by_email?.split('@')[0]].filter(Boolean).join(' · ')}
              </span>
            </div>
            <div className="movement-meta">
              <time dateTime={movement.created_at}>{formatMovementTime(movement.created_at)}</time>
              {signedBy(movement) ? <strong className="signed-by">{signedBy(movement)}</strong> : movement.created_by_email && <span className="muted">{movement.created_by_email}</span>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/* Inventario / Productos / Producción / Movimientos ------------------- */

export function ProductsView({ products, storeNames, categoryNames, title, onEdit, onDelete, onToggleActive }: CommonProps & ProductActions & { title: string }) {
  return (
    <section className="panel">
      <PanelHeader icon={Boxes} title={title} subtitle={plural(products.length, 'producto', 'productos')} />
      <ProductTable products={products} storeNames={storeNames} categoryNames={categoryNames} onEdit={onEdit} onDelete={onDelete} onToggleActive={onToggleActive} />
    </section>
  )
}

export function MovementsView({ movements, productsById, storeNames }: CommonProps) {
  return (
    <section className="panel">
      <PanelHeader icon={ArrowLeftRight} title="Historial" subtitle={plural(movements.length, 'movimiento', 'movimientos')} />
      <MovementList movements={movements} productsById={productsById} storeNames={storeNames} />
    </section>
  )
}

/* Producción --------------------------------------------------------- */

export function ProductionView({
  batches, products, allBatches, categories, productsById, storeNames, categoryNames, filteredByStore, isAdmin, onRegister, onAddProduct, onDelete,
}: {
  batches: ProductionBatch[]
  /** Productos de categorías de producción en la sucursal seleccionada. */
  products: Product[]
  allBatches: ProductionBatch[]
  categories: Category[]
  productsById: Map<string, Product>
  storeNames: Map<string, string>
  categoryNames: Map<string, string>
  filteredByStore: boolean
  isAdmin: boolean
  onRegister: (product: Product) => void
  /** Abre el formulario de producto nuevo, con la categoría de producción sugerida si hay una. */
  onAddProduct: (categoryId?: string) => void
  onDelete?: (batch: ProductionBatch) => void
}) {
  // Último lote y lotes vigentes de cada producto (los lotes llegan del más reciente al más antiguo).
  const { lastBatch, activeCount } = useMemo(() => {
    const today = toDateInput(new Date())
    const last = new Map<string, ProductionBatch>()
    const active = new Map<string, number>()
    for (const batch of allBatches) {
      if (!last.has(batch.product_id)) last.set(batch.product_id, batch)
      if (batch.consume_by >= today) active.set(batch.product_id, (active.get(batch.product_id) ?? 0) + 1)
    }
    return { lastBatch: last, activeCount: active }
  }, [allBatches])
  const productionCategories = categories.filter((category) => category.is_production)

  const emptyProducts = () => {
    if (!productionCategories.length) {
      return (
        <div className="empty">
          <Inbox aria-hidden size={28} />
          <span>
            Aún no hay categorías de producción.{' '}
            {isAdmin ? 'Crea tu primer producto de producción y su categoría en un solo paso.' : 'Pide al administrador que cree los productos de producción.'}
          </span>
          {isAdmin && (
            <button className="button button-secondary" onClick={() => onAddProduct()}>
              <Plus aria-hidden size={18} />
              Nuevo producto de producción
            </button>
          )}
        </div>
      )
    }
    return (
      <div className="empty">
        <Inbox aria-hidden size={28} />
        <span>
          {filteredByStore ? 'Esta sucursal no tiene' : 'Aún no hay'} productos en {productionCategories.length === 1 ? 'la categoría' : 'las categorías'}{' '}
          {productionCategories.map((category) => category.name).join(', ')}.
        </span>
        {isAdmin && (
          <button className="button button-secondary" onClick={() => onAddProduct(productionCategories[0].id)}>
            <Plus aria-hidden size={18} />
            Añadir producto de producción
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="stack">
      <section className="panel">
        <PanelHeader
          icon={ChefHat}
          title="Productos de producción"
          subtitle={plural(products.length, 'producto', 'productos')}
          action={
            isAdmin && products.length > 0 ? (
              <button className="link-action" onClick={() => onAddProduct(productionCategories[0]?.id)}>
                <Plus aria-hidden size={16} />
                Nuevo
              </button>
            ) : undefined
          }
        />
        {products.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Sucursal</th>
                  <th>Último lote</th>
                  <th>Lotes vigentes</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {products.map((product) => {
                  const last = lastBatch.get(product.id)
                  const active = activeCount.get(product.id) ?? 0
                  return (
                    <tr key={product.id}>
                      <td className="c-main">
                        <strong>{product.name}</strong>
                        <span className="muted">{categoryNames.get(product.category_id ?? '') ?? 'Sin categoría'}</span>
                      </td>
                      <td className="c-store">{storeNames.get(product.store_id) ?? '—'}</td>
                      <td className="c-date">
                        {last ? (
                          <>
                            <span className="d-only">{formatDay(last.prepared_on)}</span>
                            <span className="m-only">{formatShortDay(last.prepared_on)}</span>
                            <span className="muted">{formatContainer(last.quantity, last.container)}</span>
                          </>
                        ) : (
                          <span className="muted">Sin lotes</span>
                        )}
                      </td>
                      <td className="c-status">
                        {active ? (
                          <StatusBadge tone="ok" label={plural(active, 'lote vigente', 'lotes vigentes')} short={String(active)} />
                        ) : (
                          <StatusBadge tone={last ? 'out' : 'low'} label={last ? 'Sin lotes vigentes' : 'Sin producir'} />
                        )}
                      </td>
                      <td className="c-actions">
                        <div className="row-actions">
                          <button className="button button-secondary button-small" onClick={() => onRegister(product)} aria-label={`Registrar producción de ${product.name}`}>
                            <ChefHat aria-hidden size={16} />
                            <span className="label-full">Registrar</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          emptyProducts()
        )}
      </section>

      <section className="panel">
        <PanelHeader icon={Layers} title="Lotes de producción" subtitle={plural(batches.length, 'lote', 'lotes')} />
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
                      <td className="c-main">
                        <strong>{productsById.get(batch.product_id)?.name ?? 'Producto eliminado'}</strong>
                        {(signedBy(batch) || batch.created_by_email) && (
                          <span className="muted">{signedBy(batch) ?? batch.created_by_email}</span>
                        )}
                      </td>
                      <td className="c-store">{storeNames.get(batch.store_id) ?? '—'}</td>
                      <td className="c-qty">{formatContainer(batch.quantity, batch.container)}</td>
                      <td className="d-only">{formatDay(batch.prepared_on)}</td>
                      <td className="c-date">
                        <span className="d-only">{formatDay(batch.consume_by)}</span>
                        <span className="m-only">{formatShortDay(batch.consume_by)}</span>
                        <span className="muted m-only">prep. {formatShortDay(batch.prepared_on)}</span>
                      </td>
                      <td className="c-status">
                        <StatusBadge tone={status.tone} label={status.label} />
                      </td>
                      {onDelete && (
                        <td className="c-actions">
                          <div className="row-actions">
                            <IconAction icon={Trash2} label="Eliminar lote" onClick={() => onDelete(batch)} />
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
    </div>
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
      <Lock aria-hidden size={44} />
      <h2>Sabes que no puedes tocar esto</h2>
      <p>{phrase}</p>
    </section>
  )
}

/* Análisis ----------------------------------------------------------- */

const dayLabel = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })
const monthLabel = new Intl.DateTimeFormat('es-MX', { month: 'short', year: '2-digit' })
const decimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0')
const DAY = 86_400_000
const PRESETS = [7, 30, 90]

type Bucket = { key: string; label: string; in: number; out: number; /** Fin del intervalo (ms). */ end: number }

/** Máximo "redondo" para el eje, con mitad entera: 2, 4, 6, 8, 10, 20, 40… */
function niceMax(value: number) {
  if (value <= 2) return 2
  const magnitude = 10 ** Math.floor(Math.log10(value))
  for (const factor of [1, 2, 4, 6, 8, 10]) if (factor * magnitude >= value) return Math.max(2, factor * magnitude)
  return 10 * magnitude
}

function daysAgo(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - (days - 1))
  return toDateInput(date)
}

export function AnalyticsView({ products, movements, productsById, storeNames, categoryNames, categories }: CommonProps & { categories: Category[] }) {
  const [startDate, setStartDate] = useState(() => daysAgo(30))
  const [endDate, setEndDate] = useState(() => toDateInput(new Date()))
  const [productId, setProductId] = useState('')
  const [listLimit, setListLimit] = useState(15)
  const validRange = Boolean(startDate && endDate && startDate <= endDate)
  const today = toDateInput(new Date())
  const product = products.find((item) => item.id === productId)
  const activePreset = endDate === today ? PRESETS.find((days) => daysAgo(days) === startDate) : undefined
  const multiStore = new Set(products.map((item) => item.store_id)).size > 1

  const inRange = useMemo(() => {
    if (!validRange) return []
    const start = new Date(`${startDate}T00:00:00`).getTime()
    const end = new Date(`${endDate}T23:59:59.999`).getTime()
    return movements.filter((movement) => {
      const time = new Date(movement.created_at).getTime()
      return time >= start && time <= end
    })
  }, [movements, startDate, endDate, validRange])
  const scoped = useMemo(() => (product ? inRange.filter((movement) => movement.product_id === product.id) : inRange), [inRange, product])

  const { buckets, byMonth } = useMemo(() => {
    if (!validRange) return { buckets: [] as Bucket[], byMonth: false }
    const start = new Date(`${startDate}T00:00:00`)
    const end = new Date(`${endDate}T00:00:00`)
    const rangeEnd = new Date(`${endDate}T23:59:59.999`).getTime()
    const monthly = Math.round((end.getTime() - start.getTime()) / DAY) + 1 > 31
    const keyOf = (date: Date) => (monthly ? `${date.getFullYear()}-${date.getMonth()}` : toDateInput(date))
    const result: Bucket[] = []
    const cursor = new Date(start)
    if (monthly) cursor.setDate(1)
    while (cursor <= end) {
      const next = new Date(cursor)
      if (monthly) next.setMonth(next.getMonth() + 1)
      else next.setDate(next.getDate() + 1)
      result.push({ key: keyOf(cursor), label: (monthly ? monthLabel : dayLabel).format(cursor), in: 0, out: 0, end: Math.min(next.getTime() - 1, rangeEnd) })
      cursor.setTime(next.getTime())
    }
    const index = new Map(result.map((bucket, i) => [bucket.key, i]))
    for (const movement of scoped) {
      const i = index.get(keyOf(new Date(movement.created_at)))
      if (i === undefined) continue
      result[i][movementMeta(movement.type).direction] += movement.quantity
    }
    return { buckets: result, byMonth: monthly }
  }, [scoped, startDate, endDate, validRange])

  const unitsIn = buckets.reduce((total, bucket) => total + bucket.in, 0)
  const unitsOut = buckets.reduce((total, bucket) => total + bucket.out, 0)
  // Días transcurridos del periodo (sin contar días futuros) para el consumo promedio.
  const elapsedDays = validRange ? Math.max(1, Math.round((new Date(`${endDate < today ? endDate : today}T00:00:00`).getTime() - new Date(`${startDate}T00:00:00`).getTime()) / DAY) + 1) : 1
  const perDay = unitsOut / elapsedDays

  // Existencias al cierre de cada intervalo: se reconstruyen hacia atrás desde las existencias actuales.
  const stockPoints = useMemo(() => {
    if (!product) return []
    const history = movements.filter((movement) => movement.product_id === product.id)
    return buckets.map((bucket) => {
      let stock = product.stock
      for (const movement of history) {
        if (new Date(movement.created_at).getTime() <= bucket.end) continue
        stock -= movementMeta(movement.type).direction === 'in' ? movement.quantity : -movement.quantity
      }
      return { key: bucket.key, label: bucket.label, stock: Math.max(0, stock) }
    })
  }, [product, movements, buckets])

  const byType = MOVEMENT_TYPES.map((meta) => ({
    ...meta,
    units: scoped.filter((movement) => movement.type === meta.value).reduce((total, movement) => total + movement.quantity, 0),
  }))
  const typeMax = Math.max(1, ...byType.map((item) => item.units))

  const ranking = useMemo(() => {
    const totals = new Map<string, { in: number; out: number }>()
    for (const movement of inRange) {
      const entry = totals.get(movement.product_id) ?? { in: 0, out: 0 }
      entry[movementMeta(movement.type).direction] += movement.quantity
      totals.set(movement.product_id, entry)
    }
    return [...totals.entries()]
      .filter(([id, total]) => total.out > 0 && productsById.has(id))
      .sort((a, b) => b[1].out - a[1].out)
      .slice(0, 8)
  }, [inRange, productsById])
  const rankingMax = Math.max(1, ...ranking.map(([, total]) => total.out))

  const setPreset = (days: number) => {
    setStartDate(daysAgo(days))
    setEndDate(today)
  }
  const status = product ? productStatus(product) : null
  const coverage = product && perDay > 0 ? Math.floor(product.stock / perDay) : null

  return (
    <>
      <div className="analytics-filters">
        <div className="segmented" role="group" aria-label="Periodo rápido">
          {PRESETS.map((days) => (
            <button type="button" key={days} aria-pressed={activePreset === days} className={activePreset === days ? 'selected' : ''} onClick={() => setPreset(days)}>
              {days} d
            </button>
          ))}
        </div>
        <label>
          Desde
          <input type="date" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <label>
          Hasta
          <input type="date" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} />
        </label>
        <label className="analytics-product">
          Producto
          <select className={productId ? 'is-active' : undefined} value={product ? productId : ''} onChange={(event) => setProductId(event.target.value)}>
            <option value="">Todos los productos</option>
            {[...categories, { id: '', name: 'Sin categoría', is_production: false }].map((category) => {
              const items = products.filter((item) => (item.category_id ?? '') === category.id || (!category.id && !categoryNames.has(item.category_id ?? '')))
              if (!items.length) return null
              return (
                <optgroup key={category.id || 'none'} label={category.name}>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {multiStore ? ` · ${storeNames.get(item.store_id) ?? ''}` : ''}
                      {item.active ? '' : ' · inactivo'}
                    </option>
                  ))}
                </optgroup>
              )
            })}
          </select>
        </label>
      </div>

      {!validRange ? (
        <Empty text="Selecciona un rango de fechas válido." />
      ) : (
        <>
          {product && status && (
            <section className="panel product-focus">
              <div>
                <h2>{product.name}</h2>
                <p className="muted">
                  {[categoryNames.get(product.category_id ?? '') ?? 'Sin categoría', storeNames.get(product.store_id), `mín ${product.min_stock}`].filter(Boolean).join(' · ')}
                </p>
              </div>
              <StatusBadge tone={status.tone} label={status.label} short={status.label} />
              <button type="button" className="icon-button" onClick={() => setProductId('')} aria-label="Ver todos los productos" title="Ver todos los productos">
                <X aria-hidden size={18} />
              </button>
            </section>
          )}

          <section className="stats" aria-label="Resumen del periodo">
            {product && status ? (
              <Stat icon={Boxes} label="Existencias" short="Stock" value={String(product.stock)} tone={status.tone === 'off' ? undefined : (status.tone as 'ok' | 'low' | 'out')} />
            ) : (
              <Stat icon={ArrowLeftRight} label="Movimientos" short="Movs." value={String(scoped.length)} />
            )}
            <Stat icon={ArrowDownLeft} label="Entradas" value={`+${unitsIn}`} />
            <Stat icon={ArrowUpRight} label="Salidas" value={`−${unitsOut}`} />
            {product ? (
              <Stat icon={Gauge} label="Consumo diario" short="Al día" value={decimal.format(perDay)} />
            ) : (
              <Stat icon={Scale} label="Balance" value={signed(unitsIn - unitsOut)} />
            )}
          </section>

          {product && (
            <section className="panel">
              <PanelHeader
                icon={LineChart}
                title="Existencias"
                subtitle={coverage === null ? 'Sin salidas en el periodo' : `Alcanza ≈ ${plural(coverage, 'día', 'días')}`}
              />
              <StockChart points={stockPoints} min={product.min_stock} current={product.stock} />
            </section>
          )}

          <section className="panel">
            <PanelHeader
              icon={BarChart3}
              title="Entradas y salidas"
              subtitle={byMonth ? 'Por mes' : 'Por día'}
              action={
                <span className="legend">
                  <i className="in" /> Entradas <i className="out" /> Salidas
                </span>
              }
            />
            <FlowChart buckets={buckets} />
          </section>

          <div className="analytics-grid">
            <section className="panel">
              <PanelHeader icon={Layers} title="Por tipo de movimiento" subtitle="Unidades en el periodo" />
              <ul className="hbar-list">
                {byType.map((item) => (
                  <li key={item.value}>
                    <span className="hbar-label">{item.value === 'ajuste' ? 'Ajuste' : item.label}</span>
                    <span className="hbar-track">
                      <i className={`type-${item.value}`} style={{ width: `${(item.units / typeMax) * 100}%` }} />
                    </span>
                    <strong className="hbar-value">{item.direction === 'in' ? '+' : '−'}{item.units}</strong>
                  </li>
                ))}
              </ul>
            </section>

            {!product && (
              <section className="panel">
                <PanelHeader icon={TrendingDown} title="Más salidas" subtitle="Toca uno para ver su análisis" />
                {ranking.length ? (
                  <ul className="hbar-list">
                    {ranking.map(([id, total]) => {
                      const item = productsById.get(id)!
                      return (
                        <li key={id}>
                          <button type="button" className="hbar-row" onClick={() => setProductId(id)} disabled={!products.some((entry) => entry.id === id)}>
                            <span className="hbar-label">
                              {item.name}
                              {multiStore && <small className="muted"> · {storeNames.get(item.store_id)}</small>}
                            </span>
                            <span className="hbar-track">
                              <i className="type-salida" style={{ width: `${(total.out / rankingMax) * 100}%` }} />
                            </span>
                            <strong className="hbar-value">−{total.out}</strong>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <Empty text="Sin salidas en el periodo." />
                )}
              </section>
            )}
          </div>

          <section className="panel">
            <PanelHeader icon={ArrowLeftRight} title={product ? `Movimientos de ${product.name}` : 'Movimientos del periodo'} subtitle={plural(scoped.length, 'movimiento', 'movimientos')} />
            <MovementList movements={scoped.slice(0, listLimit)} productsById={productsById} storeNames={storeNames} />
            {scoped.length > listLimit && (
              <button type="button" className="show-more" onClick={() => setListLimit((current) => current + 30)}>
                Ver más ({scoped.length - listLimit} restantes)
              </button>
            )}
          </section>
        </>
      )}
    </>
  )
}

/** Barras divergentes: entradas hacia arriba y salidas hacia abajo desde el cero. Tocar una columna muestra su detalle. */
function FlowChart({ buckets }: { buckets: Bucket[] }) {
  const [active, setActive] = useState<number | null>(null)
  const top = niceMax(Math.max(0, ...buckets.map((bucket) => Math.max(bucket.in, bucket.out))))
  const every = Math.ceil(buckets.length / 7)
  const current = active !== null ? buckets[active] : null
  const totalIn = buckets.reduce((total, bucket) => total + bucket.in, 0)
  const totalOut = buckets.reduce((total, bucket) => total + bucket.out, 0)
  const shown = current ?? { label: 'Todo el periodo', in: totalIn, out: totalOut }

  return (
    <div className="chart">
      <p className="chart-readout" aria-live="polite">
        <strong>{shown.label}</strong>
        <span className="in">+{shown.in}</span>
        <span className="out">−{shown.out}</span>
        <span className="muted">balance {signed(shown.in - shown.out)}</span>
      </p>
      <div className="chart-body">
        <div className="chart-axis" aria-hidden>
          <span>+{top}</span>
          <span>+{top / 2}</span>
          <span>0</span>
          <span>−{top / 2}</span>
          <span>−{top}</span>
        </div>
        <div className="chart-plot" onMouseLeave={() => setActive(null)}>
          <div className="chart-grid flow-grid" aria-hidden>
            <i />
            <i />
            <i className="zero" />
            <i />
            <i />
          </div>
          {buckets.map((bucket, i) => (
            <button
              type="button"
              key={bucket.key}
              className={`chart-col flow-col ${active === i ? 'is-active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onClick={() => setActive(i)}
              aria-label={`${bucket.label}: ${bucket.in} de entrada, ${bucket.out} de salida`}
            >
              <span className="flow-up">{bucket.in > 0 && <i className="in" style={{ height: `${(bucket.in / top) * 100}%` }} />}</span>
              <span className="flow-down">{bucket.out > 0 && <i className="out" style={{ height: `${(bucket.out / top) * 100}%` }} />}</span>
            </button>
          ))}
        </div>
        <div className="chart-x" aria-hidden>
          {buckets.map((bucket, i) => (
            <span key={bucket.key}>{i % every === 0 ? bucket.label : ''}</span>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Línea de existencias al cierre de cada día o mes, con el mínimo como referencia. */
function StockChart({ points, min, current }: { points: { key: string; label: string; stock: number }[]; min: number; current: number }) {
  const [active, setActive] = useState<number | null>(null)
  if (!points.length) return null
  const top = niceMax(Math.max(min, ...points.map((point) => point.stock)) * 1.15)
  const every = Math.ceil(points.length / 7)
  const x = (i: number) => ((i + 0.5) / points.length) * 100
  const y = (value: number) => 100 - (value / top) * 100
  const line = points.map((point, i) => `${x(i)},${y(point.stock)}`).join(' ')
  const area = `${x(0)},100 ${line} ${x(points.length - 1)},100`
  const marker = active ?? points.length - 1
  const shown = points[marker]
  const tone = (value: number) => (value <= 0 ? 'out' : value < min ? 'low' : 'ok')

  return (
    <div className="chart">
      <p className="chart-readout" aria-live="polite">
        <strong>{active === null ? 'Hoy' : shown.label}</strong>
        <span className={`stock-${tone(active === null ? current : shown.stock)}`}>{active === null ? current : shown.stock} en existencia</span>
        <span className="muted">mínimo {min}</span>
      </p>
      <div className="chart-body">
        <div className="chart-axis chart-axis-3" aria-hidden>
          <span>{top}</span>
          <span>{top / 2}</span>
          <span>0</span>
        </div>
        <div className="chart-plot" onMouseLeave={() => setActive(null)}>
          <div className="chart-grid" aria-hidden>
            <i />
            <i />
            <i className="zero" />
          </div>
          <svg className="stock-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polygon points={area} />
            <polyline points={line} vectorEffect="non-scaling-stroke" />
          </svg>
          {min > 0 && (
            <div className="min-line" style={{ bottom: `${(min / top) * 100}%` }} aria-hidden>
              <span>mín {min}</span>
            </div>
          )}
          <span className={`stock-dot dot-${tone(shown.stock)}`} style={{ left: `${x(marker)}%`, bottom: `${(shown.stock / top) * 100}%` }} aria-hidden />
          {points.map((point, i) => (
            <button
              type="button"
              key={point.key}
              className={`chart-col ${active === i ? 'is-active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onClick={() => setActive(i)}
              aria-label={`${point.label}: ${point.stock} en existencia`}
            />
          ))}
        </div>
        <div className="chart-x" aria-hidden>
          {points.map((point, i) => (
            <span key={point.key}>{i % every === 0 ? point.label : ''}</span>
          ))}
        </div>
      </div>
    </div>
  )
}

/* Configuración ------------------------------------------------------ */

function FormButtons({ editing, onCancel }: { editing: boolean; onCancel: () => void }) {
  return (
    <>
      <button className="button" type="submit" aria-label={editing ? 'Guardar' : 'Añadir'}>
        {editing ? <Save aria-hidden size={18} /> : <Plus aria-hidden size={18} />}
        <span className="label-full">{editing ? 'Guardar' : 'Añadir'}</span>
      </button>
      {editing && (
        <button className="button button-secondary" type="button" onClick={onCancel} aria-label="Cancelar">
          <X aria-hidden size={18} />
          <span className="label-full">Cancelar</span>
        </button>
      )}
    </>
  )
}

function EditableList<T extends { id: string; name: string }>({
  icon, title, description, inputLabel, placeholder, items, normalize, onSave, onDelete,
}: {
  icon: LucideIcon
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
      <PanelHeader icon={icon} title={title} subtitle={description} />
      <form className="inline-form" onSubmit={submit}>
        <label>
          {editing ? `Editar ${inputLabel.toLowerCase()}` : `Nueva ${inputLabel.toLowerCase()}`}
          <input value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} required />
        </label>
        <FormButtons editing={Boolean(editing)} onCancel={cancel} />
      </form>
      {items.length ? (
        <ul className="simple-list">
          {items.map((item) => (
            <li key={item.id}>
              <span>{item.name}</span>
              <span className="row-actions">
                <IconAction
                  icon={Pencil}
                  label={`Editar ${item.name}`}
                  onClick={() => {
                    setEditing(item.id)
                    setValue(item.name)
                  }}
                />
                <IconAction icon={Trash2} label={`Eliminar ${item.name}`} onClick={() => onDelete(item)} />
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
      <PanelHeader icon={Layers} title="Categorías" subtitle="Agrupan los productos. Las de producción aparecen en la sección Producción." />
      <form className="inline-form" onSubmit={submit}>
        <label>
          {editing ? 'Editar categoría' : 'Nueva categoría'}
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Bebidas" required />
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={isProduction} onChange={(event) => setIsProduction(event.target.checked)} />
          De producción
        </label>
        <FormButtons editing={Boolean(editing)} onCancel={reset} />
      </form>
      {categories.length ? (
        <ul className="simple-list">
          {categories.map((category) => (
            <li key={category.id}>
              <span>
                {category.name}
                {category.is_production && <span className="chip"><ChefHat aria-hidden size={12} />De producción</span>}
              </span>
              <span className="row-actions">
                <IconAction
                  icon={Pencil}
                  label={`Editar ${category.name}`}
                  onClick={() => {
                    setEditing(category.id)
                    setName(category.name)
                    setIsProduction(category.is_production)
                  }}
                />
                <IconAction
                  icon={Trash2}
                  label={`Eliminar ${category.name}`}
                  onClick={() => {
                    if (window.confirm(`¿Eliminar la categoría ${category.name}?`)) void mutate(() => deleteRow(supabase, 'categories', category.id))
                  }}
                />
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

function EmployeesSettings({ employees, supabase, mutate }: { employees: Employee[]; supabase: SupabaseClient; mutate: Mutate }) {
  const empty = { id: null as string | null, name: '', pin: '' }
  const [form, setForm] = useState(empty)
  const [error, setError] = useState<string | null>(null)
  const editing = employees.find((item) => item.id === form.id)
  const missing = employees.filter((item) => item.active && !item.has_pin).length
  const pinRef = useRef<HTMLInputElement>(null)
  const edit = (employee: Employee) => {
    setForm({ id: employee.id, name: employee.name, pin: '' })
    setError(null)
    // Sin PIN: el cursor va directo al PIN que falta.
    setTimeout(() => (employee.has_pin ? undefined : pinRef.current?.focus()), 0)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const name = form.name.trim().replace(/\s+/g, ' ')
    if (!name) return setError('Escribe el nombre del empleado.')
    // PIN obligatorio al dar de alta y para quien aún no tiene; al editar a alguien con PIN, vacío lo conserva.
    if ((!editing || !editing.has_pin || form.pin) && !/^\d{4}$/.test(form.pin)) return setError('El PIN debe tener exactamente 4 números.')
    setError(null)
    const failure = await mutate(() => saveEmployee(supabase, { id: form.id, name, pin: form.pin, active: editing?.active ?? true }), false)
    if (failure) setError(failure)
    else setForm(empty)
  }

  const toggle = (employee: Employee) => void mutate(() => saveEmployee(supabase, { id: employee.id, name: employee.name, pin: '', active: !employee.active }))
  const remove = (employee: Employee) => {
    if (window.confirm(`¿Eliminar a ${employee.name}? Sus registros anteriores conservan su nombre.`)) void mutate(() => deleteRow(supabase, 'employees', employee.id))
  }

  return (
    <section className="panel">
      <PanelHeader
        icon={KeyRound}
        title="Empleados"
        subtitle="Firman con su PIN de 4 números"
        action={missing > 0 ? <StatusBadge tone="low" label={`${missing} sin PIN`} short={`${missing} sin PIN`} /> : undefined}
      />
      <form className="inline-form" onSubmit={submit}>
        <label>
          {editing ? `Editar a ${editing.name}` : 'Nuevo empleado'}
          <input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Nombre" required />
        </label>
        <label className="pin-label">
          {editing?.has_pin ? 'Nuevo PIN (opcional)' : 'PIN'}
          <input
            ref={pinRef}
            className="pin-input"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            value={form.pin}
            onChange={(event) => setForm((current) => ({ ...current, pin: event.target.value.replace(/\D/g, '').slice(0, 4) }))}
            placeholder={editing?.has_pin ? 'Igual' : 'PIN'}
            aria-label={editing?.has_pin ? 'Nuevo PIN, déjalo vacío para conservarlo' : 'PIN de 4 números'}
            required={!editing?.has_pin}
          />
        </label>
        <FormButtons editing={Boolean(editing)} onCancel={() => { setForm(empty); setError(null) }} />
      </form>
      {error && <p className="form-error inline-error" role="alert">{error}</p>}
      {employees.length ? (
        <ul className="simple-list">
          {employees.map((employee) => (
            <li key={employee.id} className={employee.active ? undefined : 'is-inactive'}>
              <span>
                {employee.name}
                {!employee.active && <small className="muted"> · desactivado</small>}
                {employee.active && !employee.has_pin && <small className="field-warning"> · sin PIN</small>}
              </span>
              <span className="row-actions">
                {!employee.has_pin && (
                  <button type="button" className="button button-secondary button-small" onClick={() => edit(employee)}>
                    <KeyRound aria-hidden size={16} />
                    Asignar PIN
                  </button>
                )}
                <IconAction icon={employee.active ? PowerOff : Power} label={employee.active ? `Desactivar a ${employee.name}` : `Activar a ${employee.name}`} onClick={() => toggle(employee)} />
                {employee.has_pin && <IconAction icon={Pencil} label={`Editar a ${employee.name} o cambiar su PIN`} onClick={() => edit(employee)} />}
                <IconAction icon={Trash2} label={`Eliminar a ${employee.name}`} onClick={() => remove(employee)} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty text="Sin empleados: los registros no piden PIN." />
      )}
    </section>
  )
}

export function SettingsView({ stores, employees, categories, supabase, mutate }: { stores: Store[]; employees: Employee[]; categories: Category[]; supabase: SupabaseClient; mutate: Mutate }) {
  return (
    <div className="two-columns">
      <EmployeesSettings employees={employees} supabase={supabase} mutate={mutate} />
      <CategoriesSettings categories={categories} supabase={supabase} mutate={mutate} />
      <EditableList
        icon={StoreIcon}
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
    </div>
  )
}
