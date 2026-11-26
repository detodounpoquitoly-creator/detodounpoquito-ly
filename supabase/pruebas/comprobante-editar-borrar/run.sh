#!/usr/bin/env bash
# Prueba la migración 20261126 en un cluster Postgres NUEVO y descartable (auth trust, sólo 127.0.0.1).
# Uso (Git Bash):  ./run.sh [carpeta_temporal_nueva] [puerto]
# No usa Supabase, red ni el servicio Postgres instalado. Apaga el cluster al terminar.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$AQUI/../../.." && pwd)"
BIN="${PGBIN:-/c/Program Files/PostgreSQL/17/bin}"
DIR="${1:-$(mktemp -d)/pg}"
PUERTO="${2:-55439}"
[ "$PUERTO" != "5432" ] || { echo "Puerto 5432 prohibido"; exit 1; }
[ ! -e "$DIR" ] || { echo "$DIR ya existe: usar una carpeta nueva"; exit 1; }
unset PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGDATA DATABASE_URL || true
export PGCLIENTENCODING=UTF8
mkdir -p "$DIR"; LOG="$DIR/salida"; mkdir -p "$LOG"
"$BIN/initdb" -D "$DIR/data" -U postgres -A trust -E UTF8 --no-locale >"$LOG/initdb.log"
"$BIN/pg_ctl" -D "$DIR/data" -l "$LOG/server.log" -w \
  -o "-p $PUERTO -c listen_addresses=127.0.0.1 -c cluster_name=zz_prueba -c timezone=UTC" start >"$LOG/pgctl.log" 2>&1
trap '"$BIN/pg_ctl" -D "$DIR/data" -m fast -w stop >>"$LOG/pgctl.log" 2>&1; echo "Cluster apagado ($DIR)"' EXIT
PSQL=("$BIN/psql" -X -h 127.0.0.1 -p "$PUERTO" -U postgres)
"${PSQL[@]}" -d postgres -v ON_ERROR_STOP=1 -qc "create database zz_prueba"
Q=("${PSQL[@]}" -d zz_prueba -q)

echo "== base: stubs + schema.sql"
{ cat "$AQUI/stubs.sql"
  # secuencias que schema.sql usa pero no declara
  grep -oE "nextval\('[a-z_]+'" "$REPO/supabase/schema/schema.sql" | sed -E "s/nextval\('(.*)'/create sequence if not exists public.\1;/" | sort -u
} | "${Q[@]}" -v ON_ERROR_STOP=1
# schema.sql es un volcado de referencia con las tablas en orden alfabético: se carga en 4 pasadas
# (las claves foráneas se van resolviendo) y se informan los errores que quedan en la última.
for p in 1 2 3 4; do
  { echo "set check_function_bodies = off;"; cat "$REPO/supabase/schema/schema.sql"; } | "${Q[@]}" >"$LOG/schema.log" 2>&1 || true
done
echo "errores que quedan al cargar schema.sql (sin 'ya existe'):"
grep 'ERROR:' "$LOG/schema.log" | grep -v -e 'already exists' -e 'multiple primary keys' | sort | uniq -c || true
"${Q[@]}" -v ON_ERROR_STOP=1 -f "$AQUI/extras.sql"

echo "== migraciones previas"
for m in 20261101_tipos_comprobante_completos 20261103_descuento_producto 20261103_regla_proveedor_tipo \
  20261104_accion_cta_stock_por_proveedor_tipo 20261105_funciones_accion_cta_stock 20261109_actualizar_comprobante \
  20261117_efecto_costo 20261117_perc_iibb_iva_y_iva_renglon 20261117_stock_masivo_y_bajo \
  20261119_costo_base_e_iva 20261119_proveedor_columnas_y_costo 20261120_recalcular_en_aprobacion \
  20261121_descuento_comprobante 20261123_comprobantes_modificacion 20261123_trigger_imputa_por_regla \
  20261124_signo_cta_cte_por_tipo 20261124_bloque2_cta_cte_y_correccion_impacto 20261124_bloque2_efecto_costo_en_correccion; do
  "${Q[@]}" -v ON_ERROR_STOP=0 -f "$REPO/supabase/migrations/$m.sql" >"$LOG/$m.log" 2>&1 || true
  n=$(grep -c 'ERROR:' "$LOG/$m.log" || true)
  [ "$n" = 0 ] || { echo "  $m: $n error(es)"; grep 'ERROR:' "$LOG/$m.log" | head -3; }
done
"${Q[@]}" -v ON_ERROR_STOP=1 -c "drop function if exists public.resolver_comprobante(integer,text,text,boolean,boolean);"

echo "== migración 20261126 (dos veces, cada una en una transacción)"
for v in 1 2; do
  "${Q[@]}" -v ON_ERROR_STOP=1 -1 -f "$REPO/supabase/migrations/20261126_comprobante_editar_borrar.sql" >"$LOG/migracion_$v.log" 2>&1 \
    && echo "  pasada $v OK" || { cat "$LOG/migracion_$v.log"; exit 1; }
done

echo "== escenarios"
"${Q[@]}" -v ON_ERROR_STOP=1 -f "$AQUI/pruebas.sql"
