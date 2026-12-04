import {
  ArrowLeftRight, ChartColumn, ChefHat, ClipboardList, LayoutDashboard, Package, Settings, type LucideIcon,
} from 'lucide-react'

/** Ícono de cada sección; se usa en el menú lateral, la barra inferior y el menú "Más". */
export const SECTION_ICONS: Record<string, LucideIcon> = {
  Resumen: LayoutDashboard,
  Inventario: Package,
  Movimientos: ArrowLeftRight,
  Producción: ChefHat,
  Análisis: ChartColumn,
  Productos: ClipboardList,
  Configuración: Settings,
}
