'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { deleteRow, loadInventory, translateError } from './data'
import { isLowStock } from './format'
import { MovementModal, ProductModal, type Mutate } from './modals'
import { AnalyticsView, Dashboard, MovementsView, ProductsView, SettingsView } from './views'
import { ALL_STORES, type CurrentUser, type InventoryData, type Product } from './types'

const SECTIONS = [
  { label: 'Resumen', adminOnly: false },
  { label: 'Inventario', adminOnly: false },
  { label: 'Movimientos', adminOnly: false },
  { label: 'Producción', adminOnly: false },
  { label: 'Análisis', adminOnly: false },
  { label: 'Productos', adminOnly: true },
  { label: 'Configuración', adminOnly: true },
] as const

type Section = (typeof SECTIONS)[number]['label']

const EMPTY_DATA: InventoryData = { stores: [], products: [], movements: [], tags: [], categories: [] }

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
  const [menuOpen, setMenuOpen] = useState(false)
  const [movementModalOpen, setMovementModalOpen] = useState(false)
  const [productModal, setProductModal] = useState<{ product: Product | null; category?: string } | null>(null)

  const refresh = useCallback(async () => {
    try {
      setData(await loadInventory(supabase))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? translateError(err.message) : 'No se pudo cargar el inventario.')
    } finally {
      setLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    void refresh()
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

  // Si la sucursal seleccionada deja de existir, vuelve a "Todas".
  useEffect(() => {
    if (store !== ALL_STORES && !data.stores.some((item) => item.id === store)) setStore(ALL_STORES)
  }, [data.stores, store])

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMenuOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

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
    if (!term) return storeProducts
    return storeProducts.filter((product) => `${product.name} ${categoryNames.get(product.category_id ?? '') ?? ''}`.toLowerCase().includes(term))
  }, [storeProducts, search, categoryNames])
  const visibleMovements = useMemo(
    () => data.movements.filter((movement) => store === ALL_STORES || movement.store_id === store),
    [data.movements, store],
  )
  const lowStockCount = storeProducts.filter(isLowStock).length

  const go = (section: Section) => {
    setActive(section)
    setMenuOpen(false)
  }

  const deleteProduct = (product: Product) => {
    if (!window.confirm(`¿Eliminar ${product.name}? También se eliminará su historial de movimientos.`)) return
    void mutate(() => deleteRow(supabase, 'products', product.id))
  }

  const common = { products: filteredProducts, movements: visibleMovements, productsById, storeNames, categoryNames }
  const adminActions = isAdmin ? { onEdit: (product: Product) => setProductModal({ product }), onDelete: deleteProduct } : {}

  const renderSection = () => {
    if (loading) return <p className="empty">Cargando inventario…</p>
    switch (active) {
      case 'Resumen':
        return <Dashboard {...common} go={go} />
      case 'Inventario':
        return <ProductsView {...common} title="Existencias" />
      case 'Movimientos':
        return <MovementsView {...common} />
      case 'Producción':
        return <ProductsView {...common} {...adminActions} title="Productos de producción" products={filteredProducts.filter((product) => productionCategories.has(product.category_id ?? ''))} />
      case 'Análisis':
        return <AnalyticsView {...common} />
      case 'Productos':
        return isAdmin ? <ProductsView {...common} {...adminActions} title="Catálogo" /> : null
      case 'Configuración':
        return isAdmin ? <SettingsView stores={data.stores} tags={data.tags} categories={data.categories} supabase={supabase} mutate={mutate} /> : null
    }
  }

  const showStoreFilter = active !== 'Configuración'
  const showSearch = ['Inventario', 'Producción', 'Productos'].includes(active)
  const primaryAction =
    (active === 'Productos' || active === 'Producción') && isAdmin
      ? { label: 'Añadir producto', run: () => setProductModal({ product: null, category: active === 'Producción' ? data.categories.find((item) => item.is_production)?.id : undefined }) }
      : active !== 'Configuración' && active !== 'Análisis'
        ? { label: 'Registrar movimiento', run: () => setMovementModalOpen(true), disabled: !data.products.length }
        : null

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="sidebar-top">
          <span className="brand">Mexcal</span>
          <button className="icon-button only-mobile" onClick={() => setMenuOpen(false)} aria-label="Cerrar menú">
            <X />
          </button>
        </div>
        <nav aria-label="Secciones">
          {SECTIONS.filter((section) => isAdmin || !section.adminOnly).map(({ label }) => (
            <button key={label} onClick={() => go(label)} className={`nav-item ${active === label ? 'active' : ''}`} aria-current={active === label ? 'page' : undefined}>
              {label}
              {label === 'Inventario' && lowStockCount > 0 && (
                <span className="nav-count" aria-label={`${lowStockCount} con stock bajo`}>
                  {lowStockCount}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-user">
          <strong>{currentUser.name}</strong>
          <span>{isAdmin ? 'Administrador' : 'Operador'}</span>
          <button className="link-button" onClick={signOut}>
            Cerrar sesión
          </button>
        </div>
      </aside>
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}

      <main className="main">
        <header className="page-header">
          <button className="icon-button only-mobile" onClick={() => setMenuOpen(true)} aria-label="Abrir menú">
            <Menu />
          </button>
          <h1>{active}</h1>
          {primaryAction && (
            <button className="button" onClick={primaryAction.run} disabled={'disabled' in primaryAction && primaryAction.disabled}>
              {primaryAction.label}
            </button>
          )}
        </header>

        {(showStoreFilter || showSearch) && (
          <div className="toolbar">
            {showStoreFilter && (
              <select aria-label="Sucursal" value={store} onChange={(event) => setStore(event.target.value)}>
                <option value={ALL_STORES}>Todas las sucursales</option>
                {data.stores.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            )}
            {showSearch && <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre o categoría" aria-label="Buscar productos" />}
          </div>
        )}

        {error && (
          <div className="notice" role="alert">
            <span>{error}</span>
            <button className="link-button" onClick={() => setError(null)}>
              Cerrar
            </button>
          </div>
        )}

        {!loading && !data.stores.length && active !== 'Configuración' && (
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

        {renderSection()}
      </main>

      {movementModalOpen && (
        <MovementModal
          products={data.products}
          stores={data.stores}
          tags={data.tags}
          initialStore={store}
          supabase={supabase}
          mutate={mutate}
          onClose={() => setMovementModalOpen(false)}
        />
      )}
      {productModal && isAdmin && (
        <ProductModal
          product={productModal.product}
          defaultCategory={productModal.category}
          defaultStore={store !== ALL_STORES ? store : data.stores[0]?.id}
          stores={data.stores}
          categories={data.categories}
          supabase={supabase}
          mutate={mutate}
          onClose={() => setProductModal(null)}
        />
      )}
    </div>
  )
}
