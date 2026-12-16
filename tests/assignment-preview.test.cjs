const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/VisorDatosSIG.Web/wwwroot/js/operations.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

test('la vista previa parcial habilita Guardar solo para las paradas revisadas', async () => {
    const elements = {};
    const element = id => elements[id] ??= {
        addEventListener(event, fn) { this[event] = fn; },
        querySelector: () => element('label'),
        replaceChildren() {}, append() {}, reportValidity: () => true
    };
    const root = { dataset: { operation: 'assign' }, querySelector: () => null,
        querySelectorAll: () => [], setAttribute() {}, removeAttribute() {} };
    const map = { setView() { return this; }, on(event, fn) { this[event] = fn; }, fitBounds() {} };
    const layer = () => ({ addTo() { return this; }, bindTooltip() { return this; },
        clearLayers() {}, getBounds() {} });
    const L = { map: () => map, tileLayer: layer, featureGroup: layer,
        marker: layer, polyline: layer, circleMarker: layer };
    const requests = [];
    const point = { lat: -16.38, lng: -60.96 };
    async function fetch(url, options) {
        if (url === '/api/capas') return Response.json([]);
        if (url.endsWith('/Preparacion')) return Response.json({ ready: true });
        if (url.includes('/Trabajadores')) return Response.json([{ id: 8, nombre: 'Prueba' }]);
        const input = JSON.parse(options.body);
        requests.push(input);
        return Response.json(input.preview ? { id: 42 } : {
            path: [point], stops: [{ id: 1, point }, { id: 2, point }], meters: 100, preview: 'ruta'
        });
    }
    vm.runInNewContext(source, { fetch, FormData, Option: class {}, L, window: { L },
        document: { querySelector: () => root, getElementById: element, createElement: () => ({}) } });
    await tick();
    const save = element('save-assignment');
    const count = element('operation-count');
    const calculate = () => element('assignment-form').submit({ preventDefault() {} });
    element('operation-worker').value = '8';
    count.value = '10';
    map.click({ latlng: point });
    assert.equal(save.disabled, true);
    calculate();
    await tick();
    assert.equal(requests[0].count, 10);
    assert.equal(Number(count.value), 2);
    assert.equal(save.disabled, false);
    assert.equal(element('label').textContent, 'Guardar 2 tareas');
    count.input();
    assert.equal(save.disabled, true);
    calculate();
    await tick();
    await save.click();
    assert.equal(requests.length, 3);
    assert.equal(requests[2].count, 2);
    assert.equal(requests[2].preview, 'ruta');
    assert.equal(save.disabled, true);
    assert.match(element('operation-status').textContent, /guardada #42/);
});
