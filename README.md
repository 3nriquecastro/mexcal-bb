# Mexcal · Inventario

Sistema de inventario para las sucursales del restaurante Mexcal (Next.js + Supabase).

- `/` — página de inicio con el formulario de inicio de sesión.
- `/dashboard` — panel de inventario (solo con sesión iniciada).

## Roles

| Rol | Puede |
| --- | --- |
| `admin` | Todo: productos, sucursales, etiquetas y movimientos. |
| `operador` | Consultar el inventario y registrar entradas/salidas de stock. |

Los permisos se aplican en la base de datos (Row Level Security), no solo en la interfaz.

## Configuración

1. Crea un proyecto en [Supabase](https://supabase.com).
2. En **SQL Editor**, ejecuta `supabase/migrations/0001_init.sql`.
3. En **Authentication → Providers → Email**, desactiva *Allow new users to sign up* (los usuarios solo los crea el administrador).
4. En **Authentication → Users → Add user**, crea los dos usuarios (correo y contraseña).
5. Asigna el rol de administrador a uno de ellos (el otro queda como `operador`):

   ```sql
   update public.profiles set role = 'admin' where email = 'admin@tu-dominio.com';
   -- opcional: nombre que se muestra en el panel
   update public.profiles set full_name = 'Nombre Apellido' where email = 'admin@tu-dominio.com';
   ```

6. Copia `.env.example` a `.env.local` con la URL y la *publishable key* del proyecto (**Project Settings → API Keys**).
7. Inicia sesión como administrador y da de alta las dos sucursales en **Configuración**, y luego los productos.

## Desarrollo

```bash
pnpm install
pnpm dev
```

`pnpm typecheck` revisa los tipos y `pnpm build` genera la versión de producción.
