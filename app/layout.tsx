import type { Metadata, Viewport } from 'next'
import { Amatic_SC, League_Gothic } from 'next/font/google'
import './globals.css'

// Títulos: League Gothic mientras no estén las de la marca en public/fonts (ver LEEME.md).
// Subtítulos: Amatic SC, parecida al lema del logo.
const titleFallback = League_Gothic({ subsets: ['latin'], variable: '--font-title-fallback', display: 'swap' })
const subtitleFont = Amatic_SC({ subsets: ['latin'], weight: '700', variable: '--font-subtitle-brand', display: 'swap' })

export const metadata: Metadata = {
  title: 'Mexcal · Inventario',
  description: 'Control de inventario de las sucursales de Mexcal.',
}

export const viewport: Viewport = {
  themeColor: '#000000',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={`${titleFallback.variable} ${subtitleFont.variable}`}>
      <body>{children}</body>
    </html>
  )
}
