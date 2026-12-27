# Mexcal · Inventario

Sistema de inventario para las sucursales del restaurante Mexcal (Next.js + Supabase).

- `/` — página de inicio con el formulario de inicio de sesión.
- `/dashboard` — panel de inventario (solo con sesión iniciada).

## Roles

| Rol | Puede |
| --- | --- |
| `admin` | Todo: productos, categorías, sucursales, etiquetas, movimientos y producción. |
| `operador` (colaborador) | Ver el resumen, el inventario y los movimientos; registrar entradas y salidas de stock y la producción, eligiendo entre las etiquetas que ya existen (solo el admin las crea). Análisis, Productos y Configuración le muestran un aviso. |

Los permisos se aplican en la base de datos (Row Level Security), no solo en la interfaz.

## Configuración

1. Crea un proyecto en [Supabase](https://supabase.com).
2. En **SQL Editor**, ejecuta el contenido de cada archivo de `supabase/migrations/` en orden: `0001_init.sql`, `0002_categorias.sql`, `0003_produccion.sql`, `0004_etiquetas.sql`, `0005_etiquetas_solo_admin.sql`, `0006_productos_activos.sql`, `0007_empleados_pin.sql` y `0008_etiquetas_a_empleados.sql`.
3. En **Authentication → Providers → Email**, desactiva *Allow new users to sign up* (los usuarios solo los crea el administrador).
4. En **Authentication → Users → Add user**, crea los dos usuarios (correo y contraseña).
5. Asigna el rol de administrador a uno de ellos (el otro queda como `operador`):

   ```sql
   update public.profiles set role = 'admin' where email = 'admin@tu-dominio.com';
   -- opcional: nombre que se muestra en el panel
   update public.profiles set full_name = 'Nombre Apellido' where email = 'admin@tu-dominio.com';
   ```

6. Copia `.env.example` a `.env.local` con la URL y la *publishable key* del proyecto (**Project Settings → API Keys**).
7. Inicia sesión como administrador y, en **Configuración**, da de alta las dos sucursales y las categorías. Marca como *De producción* las categorías cuyos productos deben aparecer en la sección Producción. Después añade los productos.

## Desarrollo

```bash
pnpm install
pnpm dev
```

`pnpm typecheck` revisa los tipos y `pnpm build` genera la versión de producción.
