'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  BarChart3, Bell, ChevronDown, ClipboardList, Factory, LayoutDashboard, LogOut, Menu, Package, Plus,
  Search, Settings, SlidersHorizontal, Store as StoreIcon, Tags, X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { deleteRow, loadInventory, translateError } from './data'
import { initials, isLowStock } from './format'
import { MovementModal, ProductModal, type Mutate } from './modals'
import {
  AnalyticsView, Dashboard, InventoryView, MovementsView, ProductionView, SettingsView,
} from './views'
import { ALL_STORES, PRODUCTION_CATEGORY, type CurrentUser, type InventoryData, type Product } from './types'

const NAV_ITEMS = [
  { label: 'Resumen', icon: LayoutDashboard, adminOnly: false },
  { label: 'Inventario', icon: Package, adminOnly: false },
  { label: 'Movimientos', icon: ClipboardList, adminOnly: false },
  { label: 'Análisis', icon: BarChart3, adminOnly: false },
  { label: 'Producción', icon: Factory, adminOnly: false },
  { label: 'Productos', icon: Tags, adminOnly: true },
] as const

const EMPTY_DATA: InventoryData = { stores: [], products: [], movements: [], tags: [] }

export function InventoryApp({ currentUser }: { currentUser: CurrentUser }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const isAdmin = currentUser.role === 'admin'

  const [data, setData] = useState<InventoryData>(EMPTY_DATA)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [active, setActive] = useState('Resumen')
  const [store, setStore] = useState<string>(ALL_STORES)
  const [search, setSearch] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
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

  /** Ejecuta una mutación, muestra el error si falla y recarga los datos. */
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

  // Si la sucursal seleccionada se elimina, vuelve a "Todas".
  useEffect(() => {
    if (store !== ALL_STORES && !data.stores.some((item) => item.id === store)) setStore(ALL_STORES)
  }, [data.stores, store])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        document.querySelector<HTMLInputElement>('[aria-label="Buscar productos"]')?.focus()
      }
      if (event.key === 'Escape') {
        setMenuOpen(false)
        setNotificationsOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const signOut = async () => {
    await supabase.auth.signOut()
    router.replace('/')
    router.refresh()
  }

  const storeNames = useMemo(() => new Map(data.stores.map((item) => [item.id, item.name])), [data.stores])
  const productsById = useMemo(() => new Map(data.products.map((item) => [item.id, item])), [data.products])

  const storeProducts = useMemo(
    () => data.products.filter((product) => store === ALL_STORES || product.store_id === store),
    [data.products, store],
  )
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return storeProducts
    return storeProducts.filter((product) => `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(term))
  }, [storeProducts, search])
  const visibleMovements = useMemo(
    () => data.movements.filter((movement) => store === ALL_STORES || movement.store_id === store),
    [data.movements, store],
  )
  const lowStockCount = storeProducts.filter(isLowStock).length
  const storeLabel = store === ALL_STORES ? 'Todas las sucursales' : (storeNames.get(store) ?? '')

  const go = (label: string) => {
    setActive(label)
    setMenuOpen(false)
  }
  const openNewProduct = (category?: string) => setProductModal({ product: null, category })

  const storeSelect = (label: string) => (
    <select aria-label={label} value={store} onChange={(event) => setStore(event.target.value)}>
      <option value={ALL_STORES}>Todas las sucursales</option>
      {data.stores.map((item) => (
        <option key={item.id} value={item.id}>
          {item.name}
        </option>
      ))}
    </select>
  )

  const viewProps = {
    products: filteredProducts,
    movements: visibleMovements,
    productsById,
    storeNames,
  }

  const editProduct = isAdmin ? (product: Product) => setProductModal({ product }) : undefined
  const removeProduct = isAdmin ? (product: Product) => deleteProduct(product) : undefined

  const renderView = () => {
    if (loading) return <section className="panel loading-panel">Cargando inventario…</section>
    switch (active) {
      case 'Resumen':
        return <Dashboard {...viewProps} go={go} storeCount={data.stores.length} />
      case 'Inventario':
        return <InventoryView {...viewProps} title="Inventario" onPrimary={() => setMovementModalOpen(true)} primaryLabel="Nuevo movimiento" />
      case 'Productos':
        return isAdmin ? <InventoryView {...viewProps} title="Productos" onPrimary={() => openNewProduct()} primaryLabel="Añadir producto" onEdit={editProduct} onDelete={removeProduct} /> : null
      case 'Movimientos':
        return <MovementsView {...viewProps} onAdd={() => setMovementModalOpen(true)} />
      case 'Análisis':
        return <AnalyticsView {...viewProps} storeLabel={storeLabel} />
      case 'Producción':
        return (
          <ProductionView
            {...viewProps}
            products={filteredProducts.filter((product) => product.category === PRODUCTION_CATEGORY)}
            onAddProduct={isAdmin ? () => openNewProduct(PRODUCTION_CATEGORY) : undefined}
            onEdit={editProduct}
            onDelete={removeProduct}
          />
        )
      case 'Configuración':
        return isAdmin ? <SettingsView stores={data.stores} tags={data.tags} supabase={supabase} mutate={mutate} /> : null
      default:
        return null
    }
  }

  const deleteProduct = (product: Product) => {
    if (!window.confirm(`¿Eliminar ${product.name}? También se eliminará su historial de movimientos.`)) return
    void mutate(() => deleteRow(supabase, 'products', product.id))
  }

  const firstName = currentUser.name.includes('@') ? '' : currentUser.name.split(/\s+/)[0]
  const userInitials = initials(currentUser.name)
  const showMovementButton = ['Resumen', 'Inventario', 'Movimientos', 'Producción'].includes(active)

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">M</div>
          <div>
            <strong>mexcal</strong>
            <span>gestión de inventario</span>
          </div>
          <button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Cerrar menú">
            <X />
          </button>
        </div>
        <div className="workspace-label">SUCURSAL ACTIVA</div>
        <label className="workspace-select">
          <span className="workspace-avatar">M</span>
          <span className="workspace-name">
            <span>Mexcal · Operaciones</span>
            <strong className="active-store-name">{storeLabel}</strong>
            {storeSelect('Seleccionar sucursal')}
          </span>
          <ChevronDown />
        </label>
        <nav className="nav-list" aria-label="Navegación principal">
          {NAV_ITEMS.filter((item) => isAdmin || !item.adminOnly).map(({ label, icon: Icon }) => (
            <button key={label} onClick={() => go(label)} className={`nav-item ${active === label ? 'active' : ''}`} aria-current={active === label ? 'page' : undefined}>
              <Icon />
              {label}
              {label === 'Inventario' && lowStockCount > 0 && <span className="nav-count">{lowStockCount}</span>}
            </button>
          ))}
        </nav>
        {isAdmin && (
        <div className="sidebar-section">
          <div className="workspace-label">GESTIÓN</div>
          <button className={`nav-item ${active === 'Configuración' ? 'active' : ''}`} onClick={() => go('Configuración')}>
            <Settings />
            Configuración
          </button>
        </div>
        )}
        <div className="sidebar-bottom">
          <div className="profile">
            <div className="avatar">{userInitials}</div>
            <div className="profile-text">
              <strong>{currentUser.name}</strong>
              <span>{isAdmin ? 'Administrador' : 'Operador'}</span>
            </div>
            <button className="logout-button" onClick={signOut} aria-label="Cerrar sesión" title="Cerrar sesión">
              <LogOut />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button className="icon-button menu-toggle" onClick={() => setMenuOpen(true)} aria-label="Abrir menú">
            <Menu />
          </button>
          <div className="breadcrumbs">
            <span>Mexcal</span>
            <span>/</span>
            <strong>{active}</strong>
          </div>
          <div className="top-actions">
            <div className="search-wrap">
              <Search />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar productos..." aria-label="Buscar productos" />
              <kbd>⌘ K</kbd>
            </div>
            <button className="icon-button notification" onClick={() => setNotificationsOpen(!notificationsOpen)} aria-label="Notificaciones" aria-expanded={notificationsOpen}>
              <Bell />
              {lowStockCount > 0 && <i />}
            </button>
            {notificationsOpen && (
              <div className="notification-popover">
                <strong>Notificaciones</strong>
                <span>{lowStockCount ? `${lowStockCount} productos requieren atención.` : 'No hay alertas de stock.'}</span>
                {lowStockCount > 0 && (
                  <button
                    onClick={() => {
                      go('Inventario')
                      setNotificationsOpen(false)
                    }}
                  >
                    Ver alertas
                  </button>
                )}
              </div>
            )}
            <button className="top-logout" onClick={signOut}>
              <LogOut /> Salir
            </button>
          </div>
        </header>

        <div className="content-wrap">
          {error && (
            <div className="app-error" role="alert">
              <span>{error}</span>
              <button onClick={() => setError(null)} aria-label="Cerrar aviso">
                <X size={14} />
              </button>
            </div>
          )}
          <div className="page-heading">
            <div>
              <h1>
                {active === 'Resumen' ? (firstName ? `Hola, ${firstName}` : 'Hola') : active}
                <span>✦</span>
              </h1>
              <p className="heading-subtitle">
                {active === 'Resumen' ? 'Aquí tienes el estado de tu inventario al día.' : 'Administra la operación de Mexcal desde un solo lugar.'}
              </p>
            </div>
            {active === 'Productos' && isAdmin ? (
              <button className="primary-button" onClick={() => openNewProduct()}>
                <Plus /> Añadir producto
              </button>
            ) : (
              showMovementButton && (
                <button className="primary-button" onClick={() => setMovementModalOpen(true)} disabled={!data.products.length}>
                  <Plus /> Registrar movimiento
                </button>
              )
            )}
          </div>

          <div className="filters">
            <label className="store-filter">
              <StoreIcon />
              <span className="active-filter-store">{storeLabel}</span>
              {storeSelect('Filtrar por sucursal')}
              <ChevronDown />
            </label>
            <span className="sync-label">
              <i /> Sincronizado con Supabase
            </span>
            {search && (
              <button className="filter-button" onClick={() => setSearch('')}>
                <SlidersHorizontal /> Limpiar búsqueda
              </button>
            )}
          </div>

          {!loading && !data.stores.length && active !== 'Configuración' && (
            <div className="app-error" role="status">
              {isAdmin ? (
                <>
                  <span>Aún no hay sucursales. Crea las sucursales en Configuración para empezar a registrar productos.</span>
                  <button onClick={() => go('Configuración')}>Ir a Configuración</button>
                </>
              ) : (
                <span>Aún no hay sucursales configuradas. Pide al administrador que las dé de alta.</span>
              )}
            </div>
          )}

          {renderView()}
        </div>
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
          supabase={supabase}
          mutate={mutate}
          onClose={() => setProductModal(null)}
        />
      )}
    </div>
  )
}
