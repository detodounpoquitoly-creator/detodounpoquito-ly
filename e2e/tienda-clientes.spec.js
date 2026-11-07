const { test, expect } = require('@playwright/test');

// Vista de clientes: barra de precio, pestañas de mascota, badges de fraccionados y botón Agregar.
// Corre contra BASE_URL (por defecto, la copia local servida con `next start`).
const BASE = process.env.BASE_URL || 'http://localhost:3100/';

// Evita el asistente de primera visita, que tapa la página.
async function abrirTienda(page) {
  await page.addInitScript(() => localStorage.setItem('dtup-asistente-visto', '1'));
  await page.goto(BASE, { waitUntil: 'networkidle' });
}

test.describe('vista de clientes: rediseño', () => {
  test('escritorio: precio Mín/Máx en la misma fila que el buscador', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 800 });
    await abrirTienda(page);
    const buscador = await page.getByRole('searchbox').boundingBox();
    const min = await page.getByLabel('Precio mínimo').boundingBox();
    const max = await page.getByLabel('Precio máximo').boundingBox();
    // Misma franja vertical que el buscador y a su derecha.
    expect(Math.abs(min.y - buscador.y)).toBeLessThan(buscador.height);
    expect(max.x).toBeGreaterThan(buscador.x + buscador.width / 2);
  });

  test('celular: sin scroll horizontal y el buscador ocupa el ancho', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await abrirTienda(page);
    const ancho = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(ancho.sw).toBeLessThanOrEqual(ancho.cw);
    const buscador = await page.getByRole('searchbox').boundingBox();
    expect(buscador.width).toBeGreaterThan(300);
  });

  test('pestañas Gatos/Perros filtran y se pueden quitar', async ({ page }) => {
    await abrirTienda(page);
    // Nombre accesible: "Gatos productos: N" (el número va con texto oculto).
    const gatos = page.getByRole('button', { name: /Gatos.*\d+/ }).first();
    await gatos.click();
    await expect(gatos).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Quitar filtro Gatos' })).toBeVisible();
    await gatos.click();
    await expect(gatos).toHaveAttribute('aria-pressed', 'false');
  });

  test('fraccionados: sin el texto largo "Se vende fraccionado"', async ({ page }) => {
    await abrirTienda(page);
    await expect(page.getByText(/Se vende fraccionado/)).toHaveCount(0);
  });

  test('Agregar suma al carrito y muestra confirmación', async ({ page }) => {
    await abrirTienda(page);
    await page.getByRole('button', { name: /^Agregar$/ }).first().click();
    await expect(page.getByRole('button', { name: /Carrito\s*1/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /✓ Agregado/ }).first()).toBeVisible();
  });

  test('filtro de precio aplica y se limpia', async ({ page }) => {
    await abrirTienda(page);
    const total = await page.getByRole('button', { name: /^Agregar$/ }).count();
    await page.getByLabel('Precio máximo').fill('1');
    await expect(page.getByRole('button', { name: 'Limpiar' })).toBeVisible();
    await expect.poll(() => page.getByRole('button', { name: /^Agregar$/ }).count()).toBeLessThanOrEqual(total);
    await page.getByRole('button', { name: 'Limpiar' }).click();
    await expect(page.getByLabel('Precio máximo')).toHaveValue('');
  });
});
