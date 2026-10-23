// Prueba simulada de lib/scripts/asegurar-proveedor.ts y lib/cuit.ts (cliente Supabase falso).
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { REPO, clienteFalso, validarContraEsquema, caso, informar, type Llamada, type Responder } from "./apoyo.mts";

const { asegurarProveedor }: typeof import("../lib/scripts/asegurar-proveedor") = await import(pathToFileURL(`${REPO}/lib/scripts/asegurar-proveedor.ts`).href);
const { cuitValido, formatearCuit }: typeof import("../lib/cuit") = await import(pathToFileURL(`${REPO}/lib/cuit.ts`).href);

// Formatos reales de la base: Nestlé sin guiones, Zamparo con guiones y estado en minúscula.
const PROVEEDORES = [
  { id_proveedor: 20, razon_social: "Nestlé Argentina S.A.", cuit: "30546764040", estado: "ACTIVO" },
  { id_proveedor: 27, razon_social: "Zamparo Hnos. S.R.L.", cuit: "30-70979341-8", estado: "activo" },
  { id_proveedor: 30, razon_social: "Royale Distribuidora", cuit: null, estado: "ACTIVO" },
  { id_proveedor: 31, razon_social: "Viejo SA", cuit: "30-71234567-1", estado: "INACTIVO" },
];
const responder: Responder = (l) => {
  if (l.nombre === "proveedores" && l.op === "select") return { data: PROVEEDORES, error: null };
  if (l.nombre === "proveedores" && l.op === "insert") return { data: { id_proveedor: 99, razon_social: (l.datos as { razon_social: string }).razon_social }, error: null };
  return { data: null, error: null };
};
const escrituras = (log: Llamada[]) => log.filter((l) => l.op && l.op !== "select");

await caso("CUIT: dígito verificador y formato", () => {
  assert.ok(cuitValido("30546764040") && cuitValido("30-70979341-8"));
  assert.ok(!cuitValido("30-70979341-9") && !cuitValido("123"));
  assert.equal(formatearCuit("30546764040"), "30-54676404-0");
});

await caso("encuentra por CUIT aunque esté guardado en otro formato", async () => {
  for (const [cuit, id] of [["30-54676404-0", 20], ["30709793418", 27]] as const) {
    const { sb, log } = clienteFalso(responder);
    const r = await asegurarProveedor(sb, cuit, "lo que sea");
    validarContraEsquema(log);
    assert.deepEqual([r.id_proveedor, r.creado], [id, false]);
    assert.equal(escrituras(log).length, 0, "no crea ni modifica");
  }
});

await caso("misma razón social sin CUIT: completa el CUIT en vez de duplicar", async () => {
  const valido = ["30710000000", "30710000001", "30710000002", "30710000003", "30710000004", "30710000005", "30710000006", "30710000007", "30710000008", "30710000009"].find(cuitValido)!;
  const { sb, log } = clienteFalso(responder);
  const r = await asegurarProveedor(sb, valido, "  royale distribuidora ");
  validarContraEsquema(log);
  assert.deepEqual([r.id_proveedor, r.creado], [30, false]);
  const up = escrituras(log);
  assert.equal(up.length, 1); assert.equal(up[0].op, "update");
  assert.deepEqual(up[0].datos, { cuit: formatearCuit(valido) });
});

await caso("CUIT nuevo: crea el proveedor ACTIVO con CUIT formateado", async () => {
  const valido = ["20111111110", "20111111111", "20111111112", "20111111113", "20111111114", "20111111115", "20111111116", "20111111117", "20111111118", "20111111119"].find(cuitValido)!;
  const { sb, log } = clienteFalso(responder);
  const r = await asegurarProveedor(sb, valido, "Proveedor Nuevo SRL");
  validarContraEsquema(log);
  assert.deepEqual([r.id_proveedor, r.creado], [99, true]);
  assert.deepEqual(escrituras(log)[0].datos, { razon_social: "Proveedor Nuevo SRL", cuit: formatearCuit(valido), estado: "ACTIVO" });
});

await caso("rechaza CUIT inválido, proveedor inactivo y alta sin razón social", async () => {
  const errorDe = async (cuit: string, razon: string) => (await asegurarProveedor(clienteFalso(responder).sb, cuit, razon).catch((e: Error) => e)) as Error;
  assert.match((await errorDe("30-70979341-9", "x")).message, /CUIT inválido/);
  assert.match((await errorDe("30-71234567-1", "x")).message, /inactivo/);
  const nuevo = ["20222222220", "20222222221", "20222222222", "20222222223", "20222222224", "20222222225", "20222222226", "20222222227", "20222222228", "20222222229"].find(cuitValido)!;
  assert.match((await errorDe(nuevo, " ")).message, /razón social/);
});

await caso("duplicados: mismo nombre/marca/presentación, sin importar tildes, mayúsculas ni espacios", async () => {
  const { claveDuplicado, gruposDuplicados }: typeof import("../lib/duplicados") = await import(pathToFileURL(`${REPO}/lib/duplicados.ts`).href);
  const base = { marca: null, es_fraccion: false, tipo_fraccion: null };
  const lista = [
    { id_producto: 358, nombre: "Collar Con Pañuelo Grande", ...base },
    { id_producto: 636, nombre: "collar con  panuelo grande", ...base },
    { id_producto: 688, nombre: "Collar Con Pañuelo Mediano", ...base },
    { id_producto: 1, nombre: "4 HUELLAS PERROS ADULTOS X 20 KG.", ...base },
    { id_producto: 2, nombre: "4 HUELLAS PERROS ADULTOS X 20 KG.", marca: null, es_fraccion: true, tipo_fraccion: "kg", cantidad_fraccion: 1 },
    { id_producto: 3, nombre: "4 HUELLAS PERROS ADULTOS X 20 KG.", marca: null, es_fraccion: true, tipo_fraccion: "kg", cantidad_fraccion: 5 },
  ];
  const g = gruposDuplicados(lista);
  assert.deepEqual([...g.entries()].sort(), [[358, [636]], [636, [358]]]);
  assert.notEqual(claveDuplicado(lista[3]), claveDuplicado(lista[4]), "el fraccionado no es duplicado del entero");
  assert.notEqual(claveDuplicado(lista[4]), claveDuplicado(lista[5]), "distinta cantidad de fracción");
});

informar();
