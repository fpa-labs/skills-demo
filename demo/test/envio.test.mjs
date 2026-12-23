import test from 'node:test';
import assert from 'node:assert/strict';
import { faltaParaEnvioGratis, UMBRAL_CENTIMOS } from '../envio.mjs';

test('el umbral del envío gratis es 35 € en céntimos', () => {
  assert.equal(UMBRAL_CENTIMOS, 3500);
});

test('por debajo del umbral devuelve los céntimos que faltan', () => {
  assert.equal(faltaParaEnvioGratis(0), 3500);
  assert.equal(faltaParaEnvioGratis(1250), 2250);
  assert.equal(faltaParaEnvioGratis(3499), 1);
});

test('al llegar al umbral o pasarlo devuelve 0', () => {
  assert.equal(faltaParaEnvioGratis(3500), 0);
  assert.equal(faltaParaEnvioGratis(9000), 0);
});
