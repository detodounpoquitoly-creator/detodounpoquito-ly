const { test, expect } = require('@playwright/test');
const fs = require('fs');

// Checkout con Mercado Pago. Corre contra BASE_URL (localhost, `next start`).
// Usuario de prueba: TEST_USER_FILE apunta a un JSON {"email","password"} FUERA del repo.
// Las llamadas que escriben pedidos (/api/ventas/crear) y crean la preferencia (/api/mp/preferencia)
// se mockean: así no se generan pedidos reales ni se toca Mercado Pago.
const BASE = process.env.BASE_URL || 'http://localhost:3100/';
const ARCHIVO = process.env.TEST_USER_FILE;
const MP_URL = 'http://localhost:3100/__mp-checkout-prueba';

const usuario = ARCHIVO && fs.existsSync(ARCHIVO) ? JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) : null;

async function iniciarSesion(page) {
  await page.addInitScript(() => localStorage.setItem('dtup-asistente-visto', '1'));
  await page.goto(BASE + 'login', { waitUntil: 'networkidle' });
  await page.getByPlaceholder('Correo').fill(usuario.email);
  await page.getByPlaceholder('Contraseña (mín. 6)').fill(usuario.password);
  await page.getByRole('button', { name: /entrar|ingresar/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
}

async function elegirMercadoPago(page) {
  const valor = await page.locator('select option').filter({ hasText: /mercado/i }).first().getAttribute('value');
  expect(valor, 'no hay medio Mercado Pago en la lista').not.toBeNull();
  await page.locator('select').selectOption(valor);
}

async function agregarYAbrirCarrito(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /^Agregar$/ }).first().click();
  // Agregar ya abre el carrito (drawer): no hace falta tocar el botón Carrito.
  await expect(page.getByRole('button', { name: 'Confirmar pedido' })).toBeVisible();
}

test.describe('checkout con Mercado Pago', () => {
  test.skip(!usuario, 'Falta TEST_USER_FILE con el usuario de prueba');

  test('logueado + Mercado Pago: confirmar navega a la preferencia devuelta', async ({ page }) => {
    const llamadas = [];
    await page.route('**/api/ventas/crear', (r) => { llamadas.push('ventas'); r.fulfill({ json: { id_venta: 99999 } }); });
    await page.route('**/api/mp/preferencia', (r) => { llamadas.push('mp'); r.fulfill({ json: { url: MP_URL } }); });
    await page.route(MP_URL, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>checkout de prueba</h1>' }));

    await iniciarSesion(page);
    await agregarYAbrirCarrito(page);
    await elegirMercadoPago(page);
    await page.getByRole('button', { name: 'Confirmar pedido' }).click();

    await page.waitForURL(MP_URL, { timeout: 20000 });
    expect(llamadas).toEqual(['ventas', 'mp']);
  });

  test('preferencia sin url: no navega y muestra la confirmación del pedido', async ({ page }) => {
    await page.route('**/api/ventas/crear', (r) => r.fulfill({ json: { id_venta: 99998 } }));
    await page.route('**/api/mp/preferencia', (r) => r.fulfill({ json: {} }));

    await iniciarSesion(page);
    await agregarYAbrirCarrito(page);
    await elegirMercadoPago(page);
    const antes = page.url();
    await page.getByRole('button', { name: 'Confirmar pedido' }).click();

    await expect(page.getByText(/Pedido #99998 recibido/)).toBeVisible({ timeout: 20000 });
    expect(page.url()).toBe(antes);
  });
});
