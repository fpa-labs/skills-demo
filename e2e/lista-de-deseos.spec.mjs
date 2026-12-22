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
