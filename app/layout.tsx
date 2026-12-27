import type { Metadata, Viewport } from 'next'
import { League_Gothic, Patrick_Hand } from 'next/font/google'
import './globals.css'

// Fuentes libres de respaldo mientras no estén las de la marca en public/fonts (ver LEEME.md).
const titleFallback = League_Gothic({ subsets: ['latin'], variable: '--font-title-fallback', display: 'swap' })
const subtitleFallback = Patrick_Hand({ subsets: ['latin'], weight: '400', variable: '--font-subtitle-fallback', display: 'swap' })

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
    <html lang="es" className={`${titleFallback.variable} ${subtitleFallback.variable}`}>
      <body>{children}</body>
    </html>
  )
}
