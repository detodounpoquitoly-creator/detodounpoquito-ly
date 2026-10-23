# Listas para la prueba de matching (tests/prueba-listas-proveedores.mts)

- `nestle.txt` y `zamparo.txt` **no son las listas de los proveedores**: son líneas armadas con descripciones
  reales de `alias_producto_proveedor` (Nestlé = proveedor 20, Zamparo = 27), con variaciones de mayúsculas y
  espacios, más una línea sin alias en cada una. Precios inventados.
- Royale no tiene datos de prueba: no existe como proveedor ni tiene alias.
- Las listas reales van en `reales/` como `nestle.txt|csv`, `zamparo.txt|csv` o `royale.txt|csv`
  (formato "descripción;precio", separador `;`, coma, tab o `|`). La prueba las lee si están y muestra cuántas
  filas se pueden leer; el matching contra la base real se ve con "Cargar lista" (Simular) en Proveedores.
