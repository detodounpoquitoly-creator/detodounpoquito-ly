const { test, expect } = require('@playwright/test');

const BASE = process.env.BASE_URL || 'https://detodounpoquito.vercel.app/';

test.describe('smoke dtup-web producción', () => {
  test('1. home responde 200 y título correcto', async ({ page }) => {
    const res = await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    expect(res.status()).toBe(200);
    await expect(page).toHaveTitle(/De Todo Un Poquito/i);
  });

  test('2. contadores de categorías Perros y Gatos visibles', async ({ page }) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    // Pestañas compactas: el botón tiene nombre + cantidad (ver components/mascotas.tsx).
    await expect(page.getByRole('button', { name: /Perros.*\d+/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Gatos.*\d+/ }).first()).toBeVisible();
  });

  test('3. catálogo muestra productos con botón Agregar', async ({ page }) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    const botones = page.getByRole('button', { name: /^Agregar$/ });
    await expect(botones.first()).toBeVisible();
    expect(await botones.count()).toBeGreaterThan(0);
  });

  test('4. variante fraccionada visible (4 Huellas - Adulto 20Kgrs)', async ({ page }) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await expect(page.getByText('4 Huellas - Adulto 20Kgrs', { exact: false }).first()).toBeVisible();
  });

  test('5. sin respuestas 4xx/5xx de la API en la carga', async ({ page }) => {
    const malos = [];
    page.on('response', (r) => { if (r.status() >= 400) malos.push(`${r.status()} ${r.url()}`); });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    expect(malos, malos.join('\n')).toEqual([]);
  });

  test('6. recarga mantiene el catálogo', async ({ page }) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /^Agregar$/ }).first()).toBeVisible();
  });
});
