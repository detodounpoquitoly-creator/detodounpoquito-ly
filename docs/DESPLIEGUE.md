# Despliegue y URLs

El mismo código (Next 16, App Router) se publica en dos destinos. No son apps distintas: las dos sirven
la tienda, el panel y el tablero; cambia la URL por la que se entra y la variable `MODO_INTERNO`.

| Destino | Config en el repo | URL | Uso |
|---|---|---|---|
| **Vercel** | `vercel.json` | https://detodounpoquito.vercel.app | Deploy principal y tienda pública. Corre los cron. |
| **Cloudflare Workers** (OpenNext) | `wrangler.jsonc`, `open-next.config.ts` | https://tablero.detodounpoquito-ly-0cf.workers.dev | Modo interno: la portada redirige al tablero. |

> El Worker se llama **`tablero`** (cuenta `DETODOunpoquito.Ly`, ID `0cfbd630130028739f901e2bae726eb2`)
> y se despliega con la CLI (`npx opennextjs-cloudflare build` + `npx wrangler deploy`), que es la vía
> que funciona. Las 9 variables (`NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `MP_ACCESS_TOKEN`,
> `DRIVE_ROOT_FOLDER_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `ANTHROPIC_API_KEY`) están cargadas como *secrets*
> del Worker; los `NEXT_PUBLIC_*` además tienen que estar en `.env.local` al momento del build, porque se
> inlinean ahí. Un secreto se carga con `npx wrangler secret put <NOMBRE> --name tablero` y eso publica una
> versión nueva sola. Ojo: las claves que están en Vercel no llegan al Worker; si la variable es *sensitive*
> tampoco se puede leer desde Vercel, hay que copiarla del panel del proveedor.
>
> Si el build de Turbopack falla con *"failed to create junction point … Acceso denegado"* (pasa después de
> borrar `.next`), crear el enlace a mano y repetir: `cmd /c mklink /J ".next\node_modules\web-push-5043b119f048bede" "node_modules\web-push"`.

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

- **Vercel**: merge a `main` → deploy automático (preview por PR, producción al mergear). Ojo: el proyecto de Vercel
  (`dtup-web`, dominio `detodounpoquito.vercel.app`) construye desde el repo **`dtup-web`**, no desde este.
- **Cloudflare**: `npx opennextjs-cloudflare build` y después `npx wrangler deploy` (con
  `CLOUDFLARE_ACCOUNT_ID=0cfbd630130028739f901e2bae726eb2` si hay varias cuentas). Lo que se publique es
  lo que haya en la carpeta local, no lo que esté pusheado.
