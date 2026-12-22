// Tests de demo/lista-de-deseos.html sin dependencias: Node >= 22 (node:test y
// WebSocket globales) y un Chromium del sistema manejado por CDP.
// Uso: node --test demo/test/   (CHROMIUM=/ruta/al/binario para otro navegador)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const HTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'lista-de-deseos.html'));
const WINDOWS_BINS = process.platform === 'win32' ? [
  join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Chromium', 'Application', 'chrome.exe'),
  join(process.env.LOCALAPPDATA ?? '', 'Chromium', 'Application', 'chrome.exe'),
  join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
] : [];
const BIN = process.env.CHROMIUM ?? [...WINDOWS_BINS, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find(existsSync);

// Se sirve por HTTP y no desde file://: ahí Chromium pierde a veces lo que se acaba de escribir
// en localStorage si se recarga enseguida, y los tests fallan sin haber cambiado nada.
const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(HTML));
let browser, profile, ws, nextId = 0;
const pending = new Map();
const errors = [];
const listeners = new Set();

function send(method, params = {}) {
  const id = ++nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
function waitEvent(name) {
  return new Promise((resolve) => {
    const fn = (msg) => { if (msg.method === name) { listeners.delete(fn); resolve(msg.params); } };
    listeners.add(fn);
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}
async function load(url) {
  const loaded = waitEvent('Page.loadEventFired');
  await send('Page.navigate', { url });
  await loaded;
}
async function reload() {
  const loaded = waitEvent('Page.loadEventFired');
  await send('Page.reload');
  await loaded;
}
const state = () => evaluate(`(() => {
  const cards = [...document.querySelectorAll('[data-producto]')];
  return {
    productos: cards.map((c) => ({
      id: c.dataset.producto,
      pulsado: c.querySelector('button[aria-pressed]')?.getAttribute('aria-pressed'),
      etiqueta: c.querySelector('button[aria-pressed]')?.getAttribute('aria-label') ?? '',
    })),
    lista: [...document.querySelectorAll('[data-lista-deseos] [data-producto-id]')].map((li) => li.dataset.productoId),
  };
})()`);
const click = (i) => evaluate(`document.querySelectorAll('[data-producto] button[aria-pressed]')[${i}].click()`);

before(async () => {
  assert.ok(BIN, 'No se encuentra Chromium; define CHROMIUM');
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  profile = mkdtempSync(join(tmpdir(), 'lista-deseos-'));
  browser = spawn(BIN, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !existsSync(portFile); i++) await sleep(50);
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(msg.params.type)) errors.push(JSON.stringify(msg.params.args));
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') errors.push(msg.params.entry.text);
    for (const fn of [...listeners]) fn(msg);
  };
  await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Log.enable')]);
  // Perfil nuevo en cada ejecución: localStorage empieza vacío.
  await load(`http://127.0.0.1:${server.address().port}/`);
});

after(async () => {
  // Asked to close, the browser ends its own processes first; killed, they go on writing for a moment.
  if (browser && browser.exitCode === null) {
    const gone = once(browser, 'exit');
    if (ws) ws.send(JSON.stringify({ id: ++nextId, method: 'Browser.close' }));
    else browser.kill();
    await gone;
  }
  server.closeAllConnections();
  server.close();
  if (profile) rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test('1. La página se abre sin errores en la consola', async () => {
  const s = await state();
  assert.equal(s.productos.length, 3, 'debe enseñar tres productos');
  for (const p of s.productos) {
    assert.equal(p.pulsado, 'false', `el corazón de ${p.id} empieza sin pulsar`);
    assert.notEqual(p.etiqueta.trim(), '', `el corazón de ${p.id} tiene etiqueta accesible`);
  }
  assert.deepEqual(s.lista, [], 'la lista empieza vacía');
  assert.deepEqual(errors, []);
});

test('2. Pulsar el corazón de un producto lo añade a la lista de deseos', async () => {
  const antes = await state();
  await click(0);
  const s = await state();
  assert.equal(s.productos[0].pulsado, 'true');
  assert.deepEqual(s.lista, [antes.productos[0].id]);
  assert.deepEqual(errors, []);
});

test('3. Pulsarlo otra vez lo quita', async () => {
  await click(0);
  const s = await state();
  assert.equal(s.productos[0].pulsado, 'false');
  assert.deepEqual(s.lista, []);
  assert.deepEqual(errors, []);
});

test('4. La lista sigue ahí al recargar la página', async () => {
  await click(1);
  await click(2);
  const antes = await state();
  await reload();
  const s = await state();
  assert.deepEqual(s.lista, antes.lista);
  assert.equal(s.lista.length, 2);
  assert.deepEqual(s.productos.map((p) => p.pulsado), ['false', 'true', 'true']);
  assert.deepEqual(errors, []);
});

const CLAVE = 'demo.lista-de-deseos';
const guardado = () => evaluate(`JSON.parse(localStorage.getItem('${CLAVE}'))`);
const textos = () => evaluate(`[...document.querySelectorAll('[data-lista-deseos] [data-producto-id]')].map((li) => li.textContent.replace(/\\s+/g, ' '))`);
const avisosRebaja = () => evaluate(`[...document.querySelectorAll('[data-lista-deseos] [data-producto-id]')].map((li) => ({
  producto: li.dataset.productoId,
  texto: li.querySelector('.rebaja')?.textContent.replace(/\\s+/g, ' ') ?? null,
  rebajado: li.dataset.rebajado ?? null,
}))`);
async function sembrar(datos) {
  await evaluate(`localStorage.setItem('${CLAVE}', ${JSON.stringify(JSON.stringify(datos))})`);
  await reload();
}

test('5. Al guardar se recuerda el precio de ese momento', async () => {
  await sembrar([]);
  await click(0);
  assert.deepEqual(await guardado(), [{ id: 'taza-cometa', precio: 12.5 }]);
  assert.deepEqual(await textos(), ['Taza Cometa · Guardado a 12,50 €']);
  assert.deepEqual(errors, []);
});

test('6. Una lista de solo identificadores toma el precio de hoy y queda guardada así', async () => {
  await sembrar(['mochila-brisa', 'no-existe']);
  assert.deepEqual(await guardado(), [{ id: 'mochila-brisa', precio: 49 }]);
  assert.deepEqual(await textos(), ['Mochila Brisa · Guardado a 49,00 €']);
  assert.deepEqual(errors, []);
});

test('7. El precio guardado manda sobre el de hoy, también tras recargar y guardar otro', async () => {
  await sembrar([{ id: 'taza-cometa', precio: 9.99 }]);
  await click(1);
  await reload();
  assert.deepEqual(await guardado(), [{ id: 'taza-cometa', precio: 9.99 }, { id: 'mochila-brisa', precio: 49 }]);
  assert.equal((await textos())[0], 'Taza Cometa · Guardado a 9,99 €');
  assert.deepEqual(errors, []);
});

test('8. Lo que no es válido se descarta o toma el precio de hoy', async () => {
  await sembrar([null, 7, { id: 'no-existe', precio: 1 }, { id: 'taza-cometa', precio: '<b>1</b>' }, { id: 'mochila-brisa', precio: -3 }]);
  assert.deepEqual(await guardado(), [{ id: 'taza-cometa', precio: 12.5 }, { id: 'mochila-brisa', precio: 49 }]);
  assert.deepEqual(errors, []);
});

test('9. Un producto guardado dos veces queda una sola vez, con el primer precio', async () => {
  await sembrar([{ id: 'taza-cometa', precio: 9.99 }, { id: 'mochila-brisa', precio: 49 }, { id: 'taza-cometa', precio: 12.5 }]);
  assert.deepEqual(await guardado(), [{ id: 'taza-cometa', precio: 9.99 }, { id: 'mochila-brisa', precio: 49 }]);
  assert.deepEqual(await textos(), ['Taza Cometa · Guardado a 9,99 €', 'Mochila Brisa · Guardado a 49,00 €']);
  assert.deepEqual(errors, []);
});

test('10. Una bajada de precio muestra cuánto ha bajado', async () => {
  await sembrar([{ id: 'taza-cometa', precio: 15 }]);
  await evaluate(`PRODUCTOS.find((p) => p.id === 'taza-cometa').precio = 12.5; pintarLista()`);
  assert.deepEqual(await avisosRebaja(), [{ producto: 'taza-cometa', texto: 'Ha bajado 2,50 €', rebajado: 'true' }]);
  assert.deepEqual(errors, []);
});

test('11. Si el precio es igual o sube no muestra el aviso de bajada', async () => {
  await sembrar([{ id: 'taza-cometa', precio: 12.5 }]);
  assert.deepEqual(await avisosRebaja(), [{ producto: 'taza-cometa', texto: null, rebajado: null }]);

  await evaluate(`PRODUCTOS.find((p) => p.id === 'taza-cometa').precio = 15; pintarLista()`);
  assert.deepEqual(await avisosRebaja(), [{ producto: 'taza-cometa', texto: null, rebajado: null }]);
  assert.deepEqual(errors, []);
});

// ACME-016: «Solo rebajados». La taza se guardó más cara que hoy (ha bajado); la mochila, al precio de hoy.
const soloRebajados = () => evaluate(`document.getElementById('solo-rebajados').click()`);
const filtro = () => evaluate(`(() => ({
  pulsado: document.getElementById('solo-rebajados').getAttribute('aria-pressed'),
  visibles: [...document.querySelectorAll('[data-lista-deseos] [data-producto-id]')].filter((li) => li.checkVisibility()).map((li) => li.dataset.productoId),
  mensaje: document.getElementById('sin-rebajas').textContent,
}))()`);
const SIN_REBAJAS = 'Ninguno de tus deseos ha bajado de precio';
const UNO_REBAJADO = [{ id: 'taza-cometa', precio: 15 }, { id: 'mochila-brisa', precio: 49 }];

test('12. «Solo rebajados» deja a la vista solo los deseos que han bajado, y otra vez los enseña todos', async () => {
  await sembrar(UNO_REBAJADO);
  assert.deepEqual(await filtro(), { pulsado: 'false', visibles: ['taza-cometa', 'mochila-brisa'], mensaje: '' });
  await soloRebajados();
  assert.deepEqual(await filtro(), { pulsado: 'true', visibles: ['taza-cometa'], mensaje: '' });
  await soloRebajados();
  assert.deepEqual(await filtro(), { pulsado: 'false', visibles: ['taza-cometa', 'mochila-brisa'], mensaje: '' });
  assert.deepEqual(errors, []);
});

test('13. Sin rebajados lo dice, solo mientras se filtra', async () => {
  await sembrar([{ id: 'mochila-brisa', precio: 49 }]);
  await soloRebajados();
  assert.deepEqual(await filtro(), { pulsado: 'true', visibles: [], mensaje: SIN_REBAJAS });
  await soloRebajados();
  assert.deepEqual(await filtro(), { pulsado: 'false', visibles: ['mochila-brisa'], mensaje: '' });
  assert.deepEqual(errors, []);
});

test('14. El filtro se mantiene al guardar y quitar deseos', async () => {
  await sembrar(UNO_REBAJADO);
  await soloRebajados();
  await click(2); // guardada hoy: no está rebajada
  assert.deepEqual((await filtro()).visibles, ['taza-cometa']);
  await click(0); // se quita el único rebajado
  assert.deepEqual(await filtro(), { pulsado: 'true', visibles: [], mensaje: SIN_REBAJAS });
  assert.deepEqual(errors, []);
});

test('15. Con la lista vacía solo dice que no hay nada guardado', async () => {
  await sembrar([]);
  await soloRebajados();
  assert.deepEqual(await filtro(), { pulsado: 'true', visibles: [], mensaje: '' });
  assert.deepEqual(errors, []);
});
