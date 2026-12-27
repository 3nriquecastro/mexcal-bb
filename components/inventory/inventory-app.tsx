'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, ChefHat, LogOut, MoreHorizontal, Plus, RefreshCw, Search, TriangleAlert, X } from 'lucide-react'
import { SECTION_ICONS } from './icons'
import { createClient } from '@/lib/supabase/client'
import { deleteRow, loadInventory, translateError, upsertRow } from './data'
import { isLowStock, matchesStockFilter, signedBy } from './format'
import { BatchModal, MovementModal, ProductModal, type Mutate } from './modals'
import { AnalyticsView, BlockedView, Dashboard, MovementsView, ProductionView, ProductsView, SettingsView } from './views'
import { ALL_STORES, type CurrentUser, type InventoryData, type Product, type ProductionBatch, type StockFilter } from './types'

// Los colaboradores ven todas las secciones, pero las de administrador muestran un aviso.
const SECTIONS = [
  { label: 'Resumen', adminOnly: false },
  { label: 'Inventario', adminOnly: false },
  { label: 'Movimientos', adminOnly: false },
  { label: 'Producción', adminOnly: false },
  { label: 'Análisis', adminOnly: true },
  { label: 'Productos', adminOnly: true },
  { label: 'Configuración', adminOnly: true },
] as const

const STOCK_FILTERS: { value: StockFilter; label: string }[] = [
  { value: 'all', label: 'Existencias' },
  { value: 'ok', label: 'Disponible' },
  { value: 'low', label: 'Stock bajo' },
  { value: 'out', label: 'Agotado' },
  { value: 'off', label: 'Inactivos' },
]
const ALL_CATEGORIES = 'all'
const ALL_EMPLOYEES = 'all'

type Section = (typeof SECTIONS)[number]['label']

// En el celular, estas secciones van en la barra inferior; el resto, en "Más".
const MOBILE_TABS: Section[] = ['Resumen', 'Inventario', 'Movimientos', 'Producción']
const MORE_SECTIONS = SECTIONS.filter((section) => !MOBILE_TABS.includes(section.label)).map((section) => section.label)

const EMPTY_DATA: InventoryData = { stores: [], products: [], movements: [], categories: [], batches: [], employees: [] }

export function InventoryApp({ currentUser }: { currentUser: CurrentUser }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const isAdmin = currentUser.role === 'admin'

  const [data, setData] = useState<InventoryData>(EMPTY_DATA)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [active, setActive] = useState<Section>('Resumen')
  const [store, setStore] = useState<string>(ALL_STORES)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL_CATEGORIES)
  const [stockFilter, setStockFilter] = useState<StockFilter>('all')
  const [employeeFilter, setEmployeeFilter] = useState<string>(ALL_EMPLOYEES)
  const [visit, setVisit] = useState(0)
  // null = cerrado; '' = sin producto preseleccionado; id = producto elegido desde la lista.
  const [batchModal, setBatchModal] = useState<string | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const productCreated = useRef(false)
  const [refreshing, setRefreshing] = useState(false)
  // null = cerrado; '' = sin producto preseleccionado; id = producto elegido.
  const [movementModal, setMovementModal] = useState<string | null>(null)
  // fromProduction: abierto desde Producción; al crear el producto se abre directo el registro de producción.
  // returnTo: formulario desde el que se abrió el alta; al guardar o cancelar se vuelve a él.
  const [productModal, setProductModal] = useState<{ product: Product | null; category?: string; fromProduction?: boolean; returnTo?: 'batch' | 'movement' } | null>(null)

  /** Carga todo el inventario. Devuelve si salió bien. */
  const refresh = useCallback(async () => {
    try {
      setData(await loadInventory(supabase))
      setError(null)
      return true
    } catch (err) {
      setError(err instanceof Error ? translateError(err.message) : 'No se pudo cargar el inventario.')
      return false
    } finally {
      setLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null)
  const lastLoad = useRef(Date.now())

  /** Recarga los datos y el perfil, con un giro mínimo para que se note y un aviso de confirmación. */
  const manualRefresh = async () => {
    setRefreshing(true)
    const [ok] = await Promise.all([refresh(), new Promise((resolve) => setTimeout(resolve, 700))])
    router.refresh() // vuelve a leer en el servidor el usuario y su rol
    lastLoad.current = Date.now()
    setRefreshing(false)
    if (ok) setRefreshedAt(new Date())
  }

  // El aviso "Datos actualizados" desaparece solo.
  useEffect(() => {
    if (!refreshedAt) return
    const timer = setTimeout(() => setRefreshedAt(null), 2500)
    return () => clearTimeout(timer)
  }, [refreshedAt])

  // Al volver a la app (otra pestaña o el celular bloqueado), recarga si pasó más de un minuto.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastLoad.current < 60_000) return
      lastLoad.current = Date.now()
      void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  /** Ejecuta una mutación y recarga los datos. Devuelve el mensaje de error o null. */
  const mutate = useCallback<Mutate>(
    async (action, reportGlobally = true) => {
      try {
        await action()
        await refresh()
        return null
      } catch (err) {
        const message = err instanceof Error ? translateError(err.message) : 'No se pudo guardar el cambio.'
        if (reportGlobally) setError(message)
        return message
      }
    },
    [refresh],
  )

  // Si la categoría filtrada deja de existir, quita el filtro.
  useEffect(() => {
    if (categoryFilter !== ALL_CATEGORIES && !data.categories.some((item) => item.id === categoryFilter)) setCategoryFilter(ALL_CATEGORIES)
  }, [data.categories, categoryFilter])

  // Si la sucursal seleccionada deja de existir, vuelve a "Todas".
  useEffect(() => {
    if (store !== ALL_STORES && !data.stores.some((item) => item.id === store)) setStore(ALL_STORES)
  }, [data.stores, store])

  useEffect(() => {
    if (!moreOpen) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMoreOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moreOpen])

  const signOut = async () => {
    await supabase.auth.signOut()
    router.replace('/')
    router.refresh()
  }

  const storeNames = useMemo(() => new Map(data.stores.map((item) => [item.id, item.name])), [data.stores])
  const productsById = useMemo(() => new Map(data.products.map((item) => [item.id, item])), [data.products])
  const categoryNames = useMemo(() => new Map(data.categories.map((item) => [item.id, item.name])), [data.categories])
  const productionCategories = useMemo(() => new Set(data.categories.filter((item) => item.is_production).map((item) => item.id)), [data.categories])

  const storeProducts = useMemo(
    () => data.products.filter((product) => store === ALL_STORES || product.store_id === store),
    [data.products, store],
  )
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase()
    return storeProducts
      .filter(
        (product) =>
          (categoryFilter === ALL_CATEGORIES || product.category_id === categoryFilter) &&
          matchesStockFilter(product, stockFilter) &&
          (!term || `${product.name} ${categoryNames.get(product.category_id ?? '') ?? ''}`.toLowerCase().includes(term)),
      )
      // Los inactivos (fuera de temporada) van al final.
      .sort((a, b) => Number(b.active) - Number(a.active))
  }, [storeProducts, search, categoryNames, categoryFilter, stockFilter])
  const productionProducts = useMemo(() => data.products.filter((product) => productionCategories.has(product.category_id ?? '')), [data.products, productionCategories])
  const storeProductionProducts = useMemo(
    () => productionProducts.filter((product) => store === ALL_STORES || product.store_id === store),
    [productionProducts, store],
  )
  const visibleBatches = useMemo(
    () =>
      data.batches.filter(
        (batch) => (store === ALL_STORES || batch.store_id === store) && (employeeFilter === ALL_EMPLOYEES || signedBy(batch) === employeeFilter),
      ),
    [data.batches, store, employeeFilter],
  )
  const visibleMovements = useMemo(
    () => data.movements.filter((movement) => store === ALL_STORES || movement.store_id === store),
    [data.movements, store],
  )
  // Incluye empleados ya eliminados que siguen en el historial, para no perder la trazabilidad.
  const employeeOptions = useMemo(() => {
    const names = new Set(data.employees.map((item) => item.name))
    for (const record of [...data.movements, ...data.batches]) {
      const name = signedBy(record)
      if (name) names.add(name)
    }
    return [...names].sort((a, b) => a.localeCompare(b, 'es'))
  }, [data.employees, data.movements, data.batches])
  const employeeMovements = useMemo(
    () => (employeeFilter === ALL_EMPLOYEES ? visibleMovements : visibleMovements.filter((movement) => signedBy(movement) === employeeFilter)),
    [visibleMovements, employeeFilter],
  )
  // Con empleados activos, el colaborador firma cada registro con su PIN; para el administrador es opcional.
  const activeEmployees = useMemo(() => data.employees.filter((item) => item.active), [data.employees])
  const requirePin = !isAdmin && activeEmployees.length > 0
  // Aviso para el administrador: empleados que aún no pueden firmar.
  const missingPin = isAdmin ? activeEmployees.filter((item) => !item.has_pin).length : 0
  const lowStockCount = storeProducts.filter(isLowStock).length

  const go = (section: Section) => {
    setActive(section)
    setVisit((current) => current + 1)
    setMoreOpen(false)
  }
  /** Abre Inventario mostrando exactamente lo que cuenta la tarjeta del Resumen. */
  const openInventory = (filter: StockFilter) => {
    setStockFilter(filter)
    setCategoryFilter(ALL_CATEGORIES)
    setSearch('')
    go('Inventario')
  }
  const blocked = !isAdmin && SECTIONS.some((section) => section.label === active && section.adminOnly)

  /** Cambia del formulario de movimiento o producción al alta de producto. */
  const openProductFrom = (origin: 'batch' | 'movement') => {
    if (origin === 'batch') {
      setBatchModal(null)
      setProductModal({ product: null, category: data.categories.find((item) => item.is_production)?.id, fromProduction: true, returnTo: 'batch' })
    } else {
      setMovementModal(null)
      setProductModal({ product: null, returnTo: 'movement' })
    }
  }

  const deleteBatch = (batch: ProductionBatch) => {
    if (!window.confirm('¿Eliminar este lote de producción?')) return
    void mutate(() => deleteRow(supabase, 'production_batches', batch.id))
  }

  const deleteProduct = (product: Product) => {
    if (!window.confirm(`¿Eliminar ${product.name}? También se eliminará su historial de movimientos.`)) return
    void mutate(() => deleteRow(supabase, 'products', product.id))
  }

  /** Activa o desactiva un producto de temporada sin abrir el formulario. */
  const toggleActive = (product: Product) => {
    void mutate(() => upsertRow(supabase, 'products', { active: !product.active }, product.id))
  }

  const common = { products: filteredProducts, movements: visibleMovements, productsById, storeNames, categoryNames }
  const adminActions = isAdmin ? { onEdit: (product: Product) => setProductModal({ product }), onDelete: deleteProduct, onToggleActive: toggleActive } : {}

  const renderSection = () => {
    if (blocked) return <BlockedView key={visit} />
    if (loading) return <p className="empty">Cargando inventario…</p>
    switch (active) {
      case 'Resumen':
        return <Dashboard {...common} products={storeProducts} go={go} openInventory={openInventory} />
      case 'Inventario':
        return <ProductsView {...common} title="Existencias" />
      case 'Movimientos':
        return <MovementsView {...common} movements={employeeMovements} />
      case 'Producción':
        return (
          <ProductionView
            batches={visibleBatches}
            products={storeProductionProducts}
            allBatches={data.batches}
            categories={data.categories}
            productsById={productsById}
            storeNames={storeNames}
            categoryNames={categoryNames}
            filteredByStore={store !== ALL_STORES}
            isAdmin={isAdmin}
            onRegister={(product) => setBatchModal(product.id)}
            onAddProduct={(category) => setProductModal({ product: null, category, fromProduction: true })}
            onDelete={isAdmin ? deleteBatch : undefined}
          />
        )
      case 'Análisis':
        return <AnalyticsView {...common} products={storeProducts} categories={data.categories} />
      case 'Productos':
        return <ProductsView {...common} {...adminActions} title="Catálogo" />
      case 'Configuración':
        return <SettingsView stores={data.stores} employees={data.employees} categories={data.categories} supabase={supabase} mutate={mutate} />
    }
  }

  const showStoreFilter = !blocked && active !== 'Configuración'
  const showProductFilters = !blocked && (active === 'Inventario' || active === 'Productos')
  const showEmployeeFilter = !blocked && (active === 'Movimientos' || active === 'Producción')
  // Filtros activos entre los visibles en la sección actual.
  const activeFilters =
    Number(showStoreFilter && store !== ALL_STORES) +
    Number(showEmployeeFilter && employeeFilter !== ALL_EMPLOYEES) +
    Number(showProductFilters && categoryFilter !== ALL_CATEGORIES) +
    Number(showProductFilters && stockFilter !== 'all') +
    Number(showProductFilters && search.trim() !== '')
  const clearFilters = () => {
    if (showStoreFilter) setStore(ALL_STORES)
    if (showEmployeeFilter) setEmployeeFilter(ALL_EMPLOYEES)
    if (showProductFilters) {
      setCategoryFilter(ALL_CATEGORIES)
      setStockFilter('all')
      setSearch('')
    }
  }
  const primaryAction = blocked
    ? null
    : active === 'Productos'
      ? { label: 'Añadir producto', short: 'Añadir', icon: Plus, run: () => setProductModal({ product: null }), disabled: false }
      : active === 'Producción'
        ? { label: 'Registrar producción', short: 'Registrar', icon: ChefHat, run: () => setBatchModal(''), disabled: false }
        : active === 'Resumen' || active === 'Inventario' || active === 'Movimientos'
          ? { label: 'Registrar movimiento', short: 'Registrar', icon: Plus, run: () => setMovementModal(''), disabled: false }
          : null

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-top">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="brand-logo" src="/logo-blanco.png" alt="Mexcal" width={373} height={208} />
        </div>
        <nav aria-label="Secciones">
          {SECTIONS.map(({ label }) => {
            const Icon = SECTION_ICONS[label]
            return (
              <button key={label} onClick={() => go(label)} className={`nav-item ${active === label ? 'active' : ''}`} aria-current={active === label ? 'page' : undefined}>
                <span className="nav-label">
                  <Icon aria-hidden size={18} />
                  {label}
                </span>
                {label === 'Inventario' && lowStockCount > 0 && (
                  <span className="nav-count" aria-label={`${lowStockCount} con stock bajo`}>
                    {lowStockCount}
                  </span>
                )}
                {label === 'Configuración' && missingPin > 0 && (
                  <span className="nav-count" aria-label={`${missingPin} empleados sin PIN`}>
                    {missingPin}
                  </span>
                )}
              </button>
            )
          })}
        </nav>
        <div className="sidebar-user">
          <strong>{currentUser.name}</strong>
          <span>{isAdmin ? 'Administrador' : 'Colaborador'}</span>
          <button className="signout" onClick={signOut}>
            <LogOut aria-hidden size={16} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="page-header">
          <button
            type="button"
            className={`icon-button refresh-button ${refreshing ? 'spinning' : ''}`}
            onClick={() => void manualRefresh()}
            disabled={refreshing}
            aria-label="Actualizar datos"
            title="Actualizar datos"
          >
            <RefreshCw aria-hidden size={18} />
          </button>
          <h1>{active}</h1>
          {showStoreFilter && (
            <select aria-label="Sucursal" className={`filter-select header-filter ${store !== ALL_STORES ? 'is-active' : ''}`} value={store} onChange={(event) => setStore(event.target.value)}>
              <option value={ALL_STORES}>Sucursales</option>
              {data.stores.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          )}
          {primaryAction && (
            <button className="button primary-action" onClick={primaryAction.run} disabled={primaryAction.disabled} aria-label={primaryAction.label}>
              <primaryAction.icon aria-hidden size={18} />
              <span className="label-full">{primaryAction.label}</span>
              <span className="label-short" aria-hidden>{primaryAction.short}</span>
            </button>
          )}
        </header>

        {(showProductFilters || showEmployeeFilter) && (
          <div className="toolbar">
            {showProductFilters && (
              <label className="search-field">
                <Search aria-hidden size={16} />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar" aria-label="Buscar productos" />
              </label>
            )}
            {showEmployeeFilter && (
              <select aria-label="Empleado" className={`filter-select ${employeeFilter !== ALL_EMPLOYEES ? 'is-active' : ''}`} value={employeeFilter} onChange={(event) => setEmployeeFilter(event.target.value)}>
                <option value={ALL_EMPLOYEES}>Empleados</option>
                {employeeOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            {showProductFilters && (
              <>
                <select aria-label="Categoría" className={`filter-select ${categoryFilter !== ALL_CATEGORIES ? 'is-active' : ''}`} value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                  <option value={ALL_CATEGORIES}>Categorías</option>
                  {data.categories.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <select aria-label="Existencias" className={`filter-select ${stockFilter !== 'all' ? 'is-active' : ''}`} value={stockFilter} onChange={(event) => setStockFilter(event.target.value as StockFilter)}>
                  {STOCK_FILTERS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </>
            )}
            {activeFilters > 0 && (
              <button type="button" className="filter-clear" onClick={clearFilters} aria-label="Limpiar filtros" title="Limpiar filtros">
                <X aria-hidden size={16} />
                <span className="label-full">Limpiar</span>
              </button>
            )}
          </div>
        )}

        {refreshedAt && (
          <div className="toast" role="status">
            <Check aria-hidden size={16} />
            Datos actualizados · {refreshedAt.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}
          </div>
        )}

        {error && (
          <div className="notice notice-error" role="alert">
            <span>{error}</span>
            <button className="icon-button" onClick={() => setError(null)} aria-label="Cerrar aviso" title="Cerrar">
              <X aria-hidden size={18} />
            </button>
          </div>
        )}

        {!loading && !blocked && !data.stores.length && active !== 'Configuración' && (
          <div className="notice" role="status">
            {isAdmin ? (
              <>
                <span>Aún no hay sucursales. Créalas en Configuración para empezar.</span>
                <button className="link-button" onClick={() => go('Configuración')}>
                  Ir a Configuración
                </button>
              </>
            ) : (
              <span>Aún no hay sucursales. Pide al administrador que las dé de alta.</span>
            )}
          </div>
        )}

        {!loading && missingPin > 0 && active === 'Resumen' && (
          <div className="notice notice-warning" role="status">
            <span>
              <TriangleAlert aria-hidden size={18} />
              {missingPin === 1 ? '1 empleado no tiene PIN y no puede firmar.' : `${missingPin} empleados no tienen PIN y no pueden firmar.`}
            </span>
            <button className="link-button" onClick={() => go('Configuración')}>
              Asignar PIN
            </button>
          </div>
        )}

        {renderSection()}
      </main>

      <nav className="bottom-nav" aria-label="Secciones">
        {MOBILE_TABS.map((label) => {
          const Icon = SECTION_ICONS[label]
          return (
            <button key={label} onClick={() => go(label)} className={active === label ? 'active' : ''} aria-current={active === label ? 'page' : undefined}>
              <Icon aria-hidden />
              <span>{label}</span>
              {label === 'Inventario' && lowStockCount > 0 && <span className="nav-dot" aria-label={`${lowStockCount} con stock bajo`} />}
            </button>
          )
        })}
        <button
          onClick={() => setMoreOpen(true)}
          className={MORE_SECTIONS.includes(active) ? 'active' : ''}
          aria-label="Más opciones"
          aria-expanded={moreOpen}
        >
          <MoreHorizontal aria-hidden />
          <span>Más</span>
          {missingPin > 0 && <span className="nav-dot" aria-label={`${missingPin} empleados sin PIN`} />}
        </button>
      </nav>

      {moreOpen && (
        <div className="sheet-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Más opciones" onClick={(event) => event.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="sheet-logo" src="/logo-negro.png" alt="Mexcal" width={381} height={212} />
            {MORE_SECTIONS.map((label) => {
              const Icon = SECTION_ICONS[label]
              return (
                <button key={label} className={`sheet-item ${active === label ? 'active' : ''}`} onClick={() => go(label)}>
                  <Icon aria-hidden size={20} />
                  {label}
                  {label === 'Configuración' && missingPin > 0 && <span className="nav-count sheet-count">{missingPin} sin PIN</span>}
                </button>
              )
            })}
            <div className="sheet-user">
              <strong>{currentUser.name}</strong>
              <span>{isAdmin ? 'Administrador' : 'Colaborador'}</span>
            </div>
            <button className="sheet-item" onClick={signOut}>
              <LogOut aria-hidden size={20} />
              Cerrar sesión
            </button>
          </div>
        </div>
      )}

      {movementModal !== null && (
        <MovementModal
          products={data.products}
          stores={data.stores}
          isAdmin={isAdmin}
          employees={activeEmployees}
          requirePin={requirePin}
          initialStore={store}
          initialProduct={movementModal}
          onCreateProduct={isAdmin ? () => openProductFrom('movement') : undefined}
          supabase={supabase}
          mutate={mutate}
          onClose={() => setMovementModal(null)}
        />
      )}
      {batchModal !== null && (
        <BatchModal
          products={productionProducts}
          storeNames={storeNames}
          isAdmin={isAdmin}
          employees={activeEmployees}
          requirePin={requirePin}
          initialStore={store}
          supabase={supabase}
          mutate={mutate}
          initialProduct={batchModal}
          onCreateProduct={isAdmin ? () => openProductFrom('batch') : undefined}
          onClose={() => setBatchModal(null)}
        />
      )}
      {productModal && isAdmin && (
        <ProductModal
          product={productModal.product}
          defaultCategory={productModal.category}
          preferProduction={productModal.fromProduction}
          onCreated={(id, isProduction) => {
            productCreated.current = true
            if (productModal.returnTo === 'movement') setMovementModal(id)
            // Desde Registrar producción siempre se vuelve; desde el panel, solo si quedó como producto de producción.
            else if (productModal.returnTo === 'batch' || (productModal.fromProduction && isProduction)) setBatchModal(isProduction ? id : '')
          }}
          defaultStore={store !== ALL_STORES ? store : data.stores[0]?.id}
          stores={data.stores}
          categories={data.categories}
          supabase={supabase}
          mutate={mutate}
          onClose={() => {
            // Si se abrió desde otro formulario y se canceló, vuelve a ese formulario.
            if (!productCreated.current && productModal.returnTo === 'batch') setBatchModal('')
            if (!productCreated.current && productModal.returnTo === 'movement') setMovementModal('')
            productCreated.current = false
            setProductModal(null)
          }}
        />
      )}
    </div>
  )
}
