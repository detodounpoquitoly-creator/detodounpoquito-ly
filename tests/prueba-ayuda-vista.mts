// Ayuda del panel según permisos (lib/ayuda-vista.ts): el administrador ve toda la ayuda,
// el vendedor solo la de su rol con los permisos que tiene y el cliente no ve nada.
// Sin base ni red: se leve el HTML real de content/ayuda.html y se pone.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { caso, informar, REPO } from "./apoyo.mts";
import { podarAyuda } from "../lib/ayuda-vista.ts";
import { SECCIONES, CAMPOS_PRODUCTO } from "../lib/secciones.ts";

const html = readFileSync(`${REPO}/content/ayuda.html`, "utf8");
const conId = (s: string, id: string) => s.includes(`id="${id}"`);
const sinId = (s: string, id: string) => !s.includes(`id="${id}"`);
const tarjetas = (s: string) => s.split('<details class="card"').length - 1;
const todos: string[] = [...SECCIONES.map((s) => s.k), ...CAMPOS_PRODUCTO.map((c) => c.k)];

// Que la ayuda podada quede bien formada: tarjetas y secciones con su cierre, y sin enlaces
// colgados (cada href="#x" apunta a una tarjeta que sigue existiendo).
function bienFormada(s: string) {
  assert.equal(s.split("<details").length, s.split("</details>").length, "details sin cerrar");
  assert.equal(s.split("<section").length, s.split("</section>").length, "sections sin cerrar");
  for (const m of s.matchAll(/href="#([^"]+)"/g)) assert.ok(conId(s, m[1]), `enlace colgado: #${m[1]}`);
}

await caso("el administrador ve toda la ayuda, sin tocar nada", () => {
  const out = podarAyuda(html, { rol: "administrador", permisos: [] });
  assert.equal(out, html, "la ayuda del administrador debe ser el archivo completo");
  assert.ok(conId(out, "cargar-comprobante") && conId(out, "cliente-hacer-pedido"));
});

await caso("el cliente (o sin rol) no ve ayuda", () => {
  assert.equal(podarAyuda(html, { rol: "cliente", permisos: [] }), "");
  assert.equal(podarAyuda(html, { rol: null, permisos: [] }), "");
});

await caso("el vendedor con todos los permisos ve lo suyo y nada del administrador ni del cliente", () => {
  const out = podarAyuda(html, { rol: "vendedor", permisos: todos });
  bienFormada(out);
  // Lo suyo: secciones diarias, glosario y su lista de cobertura.
  for (const id of ["registrar-venta-mostrador", "crear-producto", "drive-y-comprobantes-recibidos", "glosario-rapido", "cobertura-vendedor"]) {
    assert.ok(conId(out, id), `falta la tarjeta ${id}`);
  }
  // Nada de administrador ni de cliente: tarjetas, avisos, secciones y chips.
  for (const id of ["cargar-comprobante", "usuarios-y-permisos", "cliente-hacer-pedido", "cobertura-admin"]) {
    assert.ok(sinId(out, id), `no debería ver la tarjeta ${id}`);
  }
  assert.ok(!out.includes('data-roles="admin"'), "no debería ver los avisos ni tarjetas solo de administrador");
  assert.ok(!out.includes("<h2>Solo administrador"), "no debería ver la sección de administrador");
  assert.ok(!out.includes("<h2>Cliente: comprar"), "no debería ver la sección de cliente");
  assert.ok(!out.includes('data-rol="admin"') && !out.includes('data-rol="cliente"'), "no debería ver los chips de otros roles");
  assert.ok(out.includes('data-rol="vendedor"') && out.includes('data-rol="todo"'), "debería ver sus chips");
  assert.ok(!out.includes('href="#cargar-comprobante"'), "el acceso rápido de comprobante no aplica");
  assert.ok(out.includes('href="#crear-producto"'), "el acceso rápido de producto sí aplica");
});

await caso("un vendedor solo con Ventas ve solo lo de Ventas", () => {
  const out = podarAyuda(html, { rol: "vendedor", permisos: ["ventas"] });
  bienFormada(out);
  assert.ok(conId(out, "registrar-venta-mostrador"), "ve cómo registrar una venta");
  assert.ok(conId(out, "glosario-rapido") && conId(out, "tienda-publica-vision-general"), "ve lo general");
  for (const id of ["crear-producto", "pedidos-web-y-registro", "drive-y-comprobantes-recibidos", "confirmar-stock-real", "comprobantes-recibidos-y-compras", "propuestas-de-compra", "buscar-y-filtrar-productos"]) {
    assert.ok(sinId(out, id), `sin permiso no debería ver la tarjeta ${id}`);
  }
  assert.ok(!out.includes('href="#crear-producto"') && !out.includes('href="#confirmar-stock-real"'), "los accesos rápidos sin permiso se retiran");
  assert.ok(out.includes('href="#tienda-publica-vision-general"'), "el acceso rápido de la tienda queda");
});

await caso("un vendedor sin permisos conserva lo general", () => {
  const out = podarAyuda(html, { rol: "vendedor", permisos: [] });
  bienFormada(out);
  for (const id of ["acceso-y-roles", "glosario-rapido", "asistente-consulta", "problemas-frecuentes", "tienda-publica-vision-general"]) {
    assert.ok(conId(out, id), `falta la tarjeta general ${id}`);
  }
  assert.ok(sinId(out, "crear-producto") && sinId(out, "registrar-venta-mostrador") && sinId(out, "consultar-stock-y-alertas"));
  assert.ok(tarjetas(out) >= 10, `deberían quedar las tarjetas sin permiso, quedaron ${tarjetas(out)}`);
});

await caso("Stock solo consulta ve las tarjetas de stock, no las de producto", () => {
  const out = podarAyuda(html, { rol: "vendedor", permisos: ["stock"] });
  bienFormada(out);
  assert.ok(conId(out, "consultar-stock-y-alertas") && conId(out, "buscar-y-filtrar-productos"), "ve las de consulta de stock");
  assert.ok(sinId(out, "crear-producto") && sinId(out, "producto-venta-herramientas"), "no ve las de alta de producto");
  assert.ok(sinId(out, "confirmar-stock-real"), "sin productos.stock no ve Stock rápido");
});

await caso("cada data-perm y data-campo de la ayuda es una clave real del sistema", () => {
  for (const m of html.matchAll(/data-(?:perm|campo)="([^"]+)"/g)) {
    for (const clave of m[1].split(/\s+/)) assert.ok(todos.includes(clave), `clave desconocida en la ayuda: ${clave}`);
  }
});

informar();
