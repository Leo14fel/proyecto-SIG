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
        classList: { add() {}, remove() {} }, setAttribute() {},
        replaceChildren() {}, append() {}, reportValidity: () => true
    };
    const root = { dataset: { operation: 'assign' }, querySelector: () => null,
        querySelectorAll: () => [], setAttribute() {}, removeAttribute() {} };
    const map = { setView() { return this; }, on(event, fn) { this[event] = fn; }, fitBounds() {} };
    const layer = () => ({ addTo() { return this; }, bindTooltip() { return this; },
        clearLayers() {}, getBounds() { return { extend() { return this; } }; } });
    const L = { map: () => map, tileLayer: layer, featureGroup: layer,
        divIcon: options => options, polyline: layer, circleMarker: layer,
        marker: latlng => { marker.setLatLng(latlng); return marker; } };
    const marker = { ...layer(), on: map.on,
        dragging: { enable() { this.active = true; }, disable() { this.active = false; } },
        getLatLng() { return this.position; },
        setLatLng(p) { this.position = p; this.move?.(); }
    };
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
    const select = element('select-start');
    const confirm = element('confirm-start');
    const button = element('calculate-assignment');
    select.click();
    assert.equal(confirm.disabled, true);
    map.click({ latlng: { lat: -16, lng: -60 } });
    assert.equal(confirm.disabled, false);
    assert.equal(button.disabled, true);
    calculate();
    assert.equal(requests.length, 0);
    marker.setLatLng(point);
    assert.match(element('start-coordinates').textContent, /-16.380000, -60.960000/);
    confirm.click();
    assert.equal(marker.dragging.active, false);
    assert.equal(button.disabled, false);
    map.click({ latlng: { lat: -15, lng: -59 } });
    assert.deepEqual(marker.getLatLng(), point);
    map.click({ latlng: point });
    assert.equal(save.disabled, true);
    calculate();
    await tick();
    assert.deepEqual(requests[0].start, point);
    assert.equal(requests[0].count, 10);
    assert.equal(Number(count.value), 2);
    assert.equal(save.disabled, false);
    assert.equal(element('label').textContent, 'Guardar 2 tareas');
    select.click();
    assert.equal(marker.dragging.active, true);
    assert.equal(button.disabled, true);
    assert.equal(save.disabled, true);
    const replacement = { lat: -16.381, lng: -60.961 };
    map.click({ latlng: replacement });
    confirm.click();
    count.input();
    assert.equal(save.disabled, true);
    calculate();
    await tick();
    await save.click();
    assert.equal(requests.length, 3);
    assert.deepEqual(requests[1].start, replacement);
    assert.deepEqual(requests[2].start, replacement);
    assert.equal(requests[2].count, 2);
    assert.equal(requests[2].preview, 'ruta');
    assert.equal(save.disabled, true);
    assert.match(element('operation-status').textContent, /guardada #42/);
});
