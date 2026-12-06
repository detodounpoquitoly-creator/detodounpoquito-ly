# Despliegue y URLs

El mismo código (Next 16, App Router) se publica en dos destinos. No son apps distintas: las dos sirven
la tienda, el panel y el tablero; cambia la URL por la que se entra y la variable `MODO_INTERNO`.

| Destino | Config en el repo | URL | Uso |
|---|---|---|---|
| **Vercel** | `vercel.json` | https://detodounpoquito.vercel.app | Deploy principal y tienda pública. Corre los cron. |
| **Cloudflare Workers** (OpenNext) | `wrangler.jsonc`, `open-next.config.ts` | https://detodounpoquito-ly.clon-c1b.workers.dev | Modo interno: la portada redirige al tablero. |

> Ese Worker (`detodounpoquito-ly`, cuenta `clon-c1b`) está conectado al repo de GitHub y compila solo.
> Si la última compilación falló, el Worker sigue sirviendo la versión anterior (puede ser la plantilla
> "Hello world" si nunca se desplegó la app): revisar Implementaciones en el panel de Cloudflare.

## Qué muestra cada URL

| Ruta | Qué es |
|---|---|
| `/` | Tienda pública. Con `MODO_INTERNO=1` redirige a `/tablero`, salvo que se pida `/?tienda=1`. |
| `/tablero` | Tablero interno: baldosas de Depósito, Mostrador y Comprobante (según permisos). |
| `/tablero/mostrador` | Caja / venta en mostrador. |
| `/tablero/deposito` | Depósito. |
| `/panel` | Panel de administración (menú lateral configurable). |
| `/login` | Ingreso de usuarios. |

`MODO_INTERNO` sólo cambia la portada (`app/page.tsx`): con `1` la casa lleva al tablero. En
`wrangler.jsonc` está en `vars`; en Vercel se define (o no) en la configuración del proyecto.

## Variables y dominios

- **Drive OAuth**: la URI de redirección registrada en Google Cloud es
  `https://detodounpoquito.vercel.app/api/admin/drive/oauth/callback`. Si se usa otro dominio
  (Cloudflare, dominio propio), hay que registrar esa URI también o Google devuelve `redirect_uri_mismatch`.
- **Crons**: sólo Vercel (`vercel.json`): reposición de stock 13:00 diario (`/api/reposicion/avisar`) y
  backup semanal lunes 06:00 (`/api/backup/semanal`). En Cloudflare no corren salvo que se configuren
  Cron Triggers aparte.

## Cómo publicar

- **Vercel**: merge a `main` → deploy automático (preview por PR, producción al mergear).
- **Cloudflare**: `npx opennextjs-cloudflare build` y después `npx wrangler deploy`.
