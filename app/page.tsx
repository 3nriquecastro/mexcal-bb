'use client'

import { useState } from 'react'
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  Command,
  Factory,
  LayoutDashboard,
  Menu,
  Package,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Store,
  Tags,
  Users,
  X,
} from 'lucide-react'

const products = [
  { name: 'Mezcal Joven 750 ml', sku: 'MZJ-750-001', category: 'Mezcal', stock: 86, min: 24, value: '$48,160', status: 'Disponible', tone: 'green', stores: 'Ambas tiendas' },
  { name: 'Mezcal Reposado 750 ml', sku: 'MZR-750-002', category: 'Mezcal', stock: 18, min: 20, value: '$12,420', status: 'Stock bajo', tone: 'amber', stores: 'Roma Norte' },
  { name: 'Licor de Agave 375 ml', sku: 'LDA-375-004', category: 'Licores', stock: 42, min: 15, value: '$8,190', status: 'Disponible', tone: 'green', stores: 'Condesa' },
  { name: 'Sal de Gusano 100 g', sku: 'SG-100-008', category: 'Complementos', stock: 7, min: 12, value: '$1,260', status: 'Por reordenar', tone: 'red', stores: 'Roma Norte' },
  { name: 'Mezcal Pechuga 750 ml', sku: 'MZP-750-003', category: 'Ediciones especiales', stock: 12, min: 6, value: '$14,880', status: 'Disponible', tone: 'green', stores: 'Condesa' },
]

const movements = [
  { title: 'Entrada de producción', detail: 'Mezcal Joven 750 ml · 24 unidades', time: 'Hoy, 10:42', user: 'AR', type: 'in' },
  { title: 'Salida de inventario', detail: 'Licor de Agave 375 ml · 6 unidades', time: 'Hoy, 09:18', user: 'MC', type: 'out' },
  { title: 'Entrada de producción', detail: 'Sal de Gusano 100 g · 18 unidades', time: 'Ayer, 16:05', user: 'AR', type: 'in' },
  { title: 'Ajuste de inventario', detail: 'Mezcal Reposado 750 ml · -2 unidades', time: 'Ayer, 12:31', user: 'JP', type: 'out' },
]

export default function Page() {
  const [active, setActive] = useState('Resumen')
  const [store, setStore] = useState('Todas las tiendas')
  const [menuOpen, setMenuOpen] = useState(false)
  const [search, setSearch] = useState('')
  const filtered = products.filter((product) => product.name.toLowerCase().includes(search.toLowerCase()))

  const navItems = [
    { label: 'Resumen', icon: LayoutDashboard },
    { label: 'Inventario', icon: Package },
    { label: 'Movimientos', icon: ClipboardList },
    { label: 'Producción', icon: Factory },
    { label: 'Productos', icon: Tags },
  ]

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="brand"><div className="brand-mark">M</div><div><strong>mexcal</strong><span>gestión de inventario</span></div><button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Cerrar menú"><X /></button></div>
        <div className="workspace-label">ESPACIO DE TRABAJO</div>
        <button className="workspace-select"><span className="workspace-avatar">M</span><span className="workspace-name">Mexcal · Operaciones</span><ChevronDown /></button>
        <nav className="nav-list" aria-label="Navegación principal">
          {navItems.map(({ label, icon: Icon }) => <button key={label} onClick={() => { setActive(label); setMenuOpen(false) }} className={`nav-item ${active === label ? 'active' : ''}`}><Icon />{label}{label === 'Inventario' && <span className="nav-count">2</span>}</button>)}
        </nav>
        <div className="sidebar-section"><div className="workspace-label">GESTIÓN</div><button className="nav-item"><Users />Usuarios</button><button className="nav-item"><Settings />Configuración</button></div>
        <div className="sidebar-bottom"><div className="help-card"><CircleHelp /><div><strong>¿Necesitas ayuda?</strong><span>Consulta el centro de soporte</span></div></div><div className="profile"><div className="avatar">AR</div><div className="profile-text"><strong>Alberto Ruiz</strong><span>Administrador</span></div><ChevronDown /></div></div>
      </aside>

      <main className="main-content">
        <header className="topbar"><button className="icon-button menu-toggle" onClick={() => setMenuOpen(true)} aria-label="Abrir menú"><Menu /></button><div className="breadcrumbs"><span>Mexcal</span><span>/</span><strong>{active}</strong></div><div className="top-actions"><div className="search-wrap"><Search /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar productos..." aria-label="Buscar productos" /><kbd>⌘ K</kbd></div><button className="icon-button notification" aria-label="Notificaciones"><Bell /><i /></button><div className="top-avatar">AR</div></div></header>
        <div className="content-wrap">
          <div className="page-heading"><div><p className="eyebrow">MIÉRCOLES, 12 DE JUNIO DE 2024</p><h1>Buenos días, Alberto <span>✦</span></h1><p className="heading-subtitle">Aquí tienes el estado de tu inventario al día.</p></div><button className="primary-button"><Plus /> Registrar movimiento</button></div>
          <div className="filters"><button className="store-filter" onClick={() => setStore(store === 'Todas las tiendas' ? 'Roma Norte' : store === 'Roma Norte' ? 'Condesa' : 'Todas las tiendas')}><Store />{store}<ChevronDown /></button><span className="sync-label"><i /> Actualizado hace 5 min</span><button className="filter-button"><SlidersHorizontal /> Más filtros</button></div>

          <section className="stats-grid" aria-label="Resumen de inventario"><StatCard icon={<Package />} label="Productos en inventario" value="163" change="+8.4%" note="vs. mes anterior" tone="olive"/><StatCard icon={<AlertTriangle />} label="Alertas de stock" value="2" change="Requieren atención" note="productos por debajo del mínimo" tone="amber" alert/><StatCard icon={<BarChart3 />} label="Valor del inventario" value="$84,910" change="+12.6%" note="vs. mes anterior" tone="copper"/><StatCard icon={<Store />} label="Tiendas activas" value="2" change="100%" note="operativas" tone="blue"/></section>

          <div className="dashboard-grid"><section className="panel inventory-panel"><div className="panel-header"><div><h2>Inventario actual</h2><p>Productos con mayor movimiento y alertas recientes</p></div><button className="text-button" onClick={() => setActive('Inventario')}>Ver inventario completo <ArrowUpRight /></button></div><div className="table-wrap"><table><thead><tr><th>Producto</th><th>Existencias</th><th>Valor total</th><th>Estado</th></tr></thead><tbody>{filtered.map((product) => <tr key={product.sku}><td><div className="product-cell"><div className={`product-icon ${product.tone}`}><Package /></div><div><strong>{product.name}</strong><span>{product.sku} · {product.category}</span></div></div></td><td><strong>{product.stock} <small>uds.</small></strong><span className="store-text">{product.stores}</span></td><td className="value-cell">{product.value}</td><td><span className={`status ${product.tone}`}><i />{product.status}</span></td></tr>)}</tbody></table></div></section><section className="panel movement-panel"><div className="panel-header"><div><h2>Actividad reciente</h2><p>Últimos movimientos registrados</p></div><button className="icon-button"><SlidersHorizontal /></button></div><div className="movement-list">{movements.map((movement, index) => <div className="movement" key={index}><div className={`movement-icon ${movement.type}`}>{movement.type === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</div><div className="movement-info"><strong>{movement.title}</strong><span>{movement.detail}</span><small>{movement.time}</small></div><div className="movement-user">{movement.user}</div></div>)}</div><button className="full-link" onClick={() => setActive('Movimientos')}>Ver todos los movimientos <ArrowUpRight /></button></section></div>

          <section className="insight-banner"><div className="insight-icon"><AlertTriangle /></div><div><strong>Hay 2 productos que necesitan tu atención</strong><p>El stock de Mezcal Reposado y Sal de Gusano está por debajo del mínimo establecido.</p></div><button className="outline-button" onClick={() => setActive('Inventario')}>Revisar alertas <ArrowUpRight /></button></section>
        </div>
      </main>
    </div>
  )
}

function StatCard({ icon, label, value, change, note, tone, alert = false }: { icon: React.ReactNode; label: string; value: string; change: string; note: string; tone: string; alert?: boolean }) {
  return <div className="stat-card"><div className={`stat-icon ${tone}`}>{icon}</div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className={`stat-change ${alert ? 'warning' : ''}`}>{!alert && <ArrowUpRight />}{change}</div><div className="stat-note">{note}</div></div>
}
