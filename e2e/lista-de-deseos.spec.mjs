import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

const PAGE = pathToFileURL('demo/lista-de-deseos.html').href;
const heart = (page, name) => page.getByRole('button', { name: `Guardar ${name} en la lista de deseos` });
const wishes = (page) => page.locator('[data-lista-deseos] [data-producto-id]');

test.beforeEach(async ({ page }) => { await page.goto(PAGE); });

test('pulsar el corazón guarda el producto', async ({ page }) => {
  await heart(page, 'Taza Cometa').click();
  await expect(wishes(page)).toHaveText([/Taza Cometa/]);
  await expect(heart(page, 'Taza Cometa')).toHaveAttribute('aria-pressed', 'true');
});

test('pulsarlo otra vez lo quita', async ({ page }) => {
  await heart(page, 'Taza Cometa').click();
  await heart(page, 'Taza Cometa').click();
  await expect(wishes(page)).toHaveCount(0);
  await expect(page.getByText('Todavía no has guardado ningún producto.')).toBeVisible();
});

test('la lista sigue ahí al recargar', async ({ page }) => {
  await heart(page, 'Mochila Brisa').click();
  await page.reload();
  await expect(wishes(page)).toHaveText([/Mochila Brisa/]);
});

test('el corazón se maneja con el teclado', async ({ page }) => {
  await heart(page, 'Lámpara Luciérnaga').focus();
  await page.keyboard.press('Enter');
  await expect(wishes(page)).toHaveText([/Lámpara Luciérnaga/]);
});

const CLAVE = 'demo.lista-de-deseos';
// Se siembra una sola vez: al recargar manda lo que la página haya dejado guardado.
async function sembrar(page, datos) {
  await page.evaluate(([clave, valor]) => localStorage.setItem(clave, valor), [CLAVE, JSON.stringify(datos)]);
  await page.reload();
}

test('al guardar un producto se ve el precio al que se guardó', async ({ page }) => {
  await heart(page, 'Taza Cometa').click();
  await expect(wishes(page)).toHaveText([/Taza Cometa.*Guardado a 12,50\s€/]);
});

test('una lista del formato anterior sigue ahí, con el precio de hoy', async ({ page }) => {
  await sembrar(page, ['taza-cometa', 'mochila-brisa']);
  await expect(wishes(page)).toHaveText([/Taza Cometa.*Guardado a 12,50\s€/, /Mochila Brisa.*Guardado a 49,00\s€/]);
  await expect(heart(page, 'Taza Cometa')).toHaveAttribute('aria-pressed', 'true');
});

test('el precio guardado no cambia al recargar', async ({ page }) => {
  // Un precio distinto del de hoy: solo así se distingue el guardado del actual.
  await sembrar(page, [{ id: 'taza-cometa', precio: 9.99 }]);
  await page.reload();
  await expect(wishes(page)).toHaveText([/Taza Cometa.*Guardado a 9,99\s€/]);
});

test('una bajada de precio muestra cuánto ha bajado', async ({ page }) => {
  await sembrar(page, [{ id: 'taza-cometa', precio: 15 }]);
  await page.evaluate(() => {
    PRODUCTOS.find((p) => p.id === 'taza-cometa').precio = 12.5;
    pintarLista();
  });
  await expect(wishes(page)).toHaveAttribute('data-rebajado', 'true');
  await expect(wishes(page).locator('.rebaja')).toHaveText('Ha bajado 2,50 €');
});

test('si el precio es igual o sube no muestra el aviso de bajada', async ({ page }) => {
  await sembrar(page, [{ id: 'taza-cometa', precio: 12.5 }]);
  await expect(wishes(page)).not.toHaveAttribute('data-rebajado');
  await expect(wishes(page).locator('.rebaja')).toHaveCount(0);

  await page.evaluate(() => {
    PRODUCTOS.find((p) => p.id === 'taza-cometa').precio = 15;
    pintarLista();
  });
  await expect(wishes(page)).not.toHaveAttribute('data-rebajado');
  await expect(wishes(page).locator('.rebaja')).toHaveCount(0);
});

// QA: dos pestañas abiertas pueden dejar el mismo producto guardado dos veces.
test('un producto guardado dos veces sale una sola vez', async ({ page }) => {
  await sembrar(page, [{ id: 'taza-cometa', precio: 9.99 }, { id: 'taza-cometa', precio: 12.5 }]);
  await expect(wishes(page)).toHaveText([/Taza Cometa.*Guardado a 9,99\s€/]);
});
