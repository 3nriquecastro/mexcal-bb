'use client'

import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, ArrowLeftRight, Boxes, ChefHat, CircleCheck, CircleX, Inbox, Lock, PackageX, Pencil, Plus, Save, Tags, Store as StoreIcon,
  Trash2, TriangleAlert, Wallet, Layers, X, type LucideIcon,
} from 'lucide-react'
import { deleteRow, upsertRow } from './data'
import {
  batchStatus, normalizeTag, formatContainer, formatCompactCurrency, formatCurrency, formatDay, formatShortDay, formatMovementTime, isLowStock, movementDetail, movementMeta, productStatus, toDateInput,
} from './format'
import type { Mutate } from './modals'
import type { Category, Movement, Product, ProductionBatch, StockFilter, Store, Tag } from './types'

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
function IconAction({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" className="icon-button" onClick={onClick} aria-label={label} title={label}>
      <Icon aria-hidden size={18} />
    </button>
  )
}

const STATUS_ICONS: Record<string, LucideIcon> = { ok: CircleCheck, low: TriangleAlert, out: CircleX }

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
                {[meta.label, storeNames.get(movement.store_id), movement.comment, movement.tags.join(' '), movement.created_by_email?.split('@')[0]].filter(Boolean).join(' · ')}
              </span>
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
      <PanelHeader icon={Boxes} title={title} subtitle={plural(products.length, 'producto', 'productos')} />
      <ProductTable products={products} storeNames={storeNames} categoryNames={categoryNames} onEdit={onEdit} onDelete={onDelete} />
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
                        {(batch.tags.length > 0 || batch.created_by_email) && (
                          <span className="muted">{[batch.tags.join(' '), batch.created_by_email].filter(Boolean).join(' · ')}</span>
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
            <Stat icon={ArrowLeftRight} label="Movimientos" value={String(inRange.length)} />
            <Stat icon={ArrowDownLeft} label="Unidades de entrada" value={String(unitsIn)} tone="ok" />
            <Stat icon={ArrowUpRight} label="Unidades de salida" value={String(unitsOut)} tone="out" />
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

export function SettingsView({ stores, tags, categories, supabase, mutate }: { stores: Store[]; tags: Tag[]; categories: Category[]; supabase: SupabaseClient; mutate: Mutate }) {
  return (
    <div className="two-columns">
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
      <EditableList
        icon={Tags}
        title="Etiquetas"
        description="Clasifican los movimientos. Los movimientos anteriores conservan su etiqueta."
        inputLabel="Etiqueta"
        placeholder="Ej. merma"
        items={tags}
        normalize={normalizeTag}
        onSave={(name, id) => mutate(() => upsertRow(supabase, 'tags', { name }, id))}
        onDelete={(tag) => {
          if (window.confirm(`¿Eliminar ${tag.name}? Dejará de aparecer en nuevos movimientos.`)) void mutate(() => deleteRow(supabase, 'tags', tag.id))
        }}
      />
    </div>
  )
}
