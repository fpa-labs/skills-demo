import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('campana.json tiene el código, el umbral y la función del envío gratis', () => {
  const campana = JSON.parse(readFileSync(new URL('../campana.json', import.meta.url), 'utf8'));

  assert.equal(typeof campana.codigo, 'string');
  assert.notEqual(campana.codigo.trim(), '');
  assert.equal(campana.umbralCentimos, 3500);
  assert.equal(campana.funcion, 'faltaParaEnvioGratis');
  assert.equal(campana.moneda, 'EUR');
});
