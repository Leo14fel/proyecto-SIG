const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/VisorDatosSIG.Web/wwwroot/js/operations.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function setup(mode) {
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
    const pins = [];
    const layer = () => ({ remove() {}, on: map.on, setStyle() {}, setRadius() {}, addTo() { return this; }, bindTooltip() { return this; },
        clearLayers() {}, getBounds() { return { extend() { return this; } }; } });
    const L = { map: () => map, tileLayer: layer, featureGroup: layer,
        divIcon: options => options, polyline: layer, circleMarker: (_, options) => {
            const pin = layer();
            if (options.interactive !== false) pins.push(pin);
            return pin;
        },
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
        if (url.includes('/Destinos')) return Response.json([1,2,3].map(id => ({ id, ...point })));
        const input = JSON.parse(options.body);
        requests.push(input);
        return Response.json(input.preview ? { id: 42 } : {
            path: [point], stops: (input.destinationIds || [1, 2]).map(id => ({ id, point })), meters: 100, preview: 'ruta'
        });
    }
    element('destination-mode').value = mode;
    vm.runInNewContext(source, { fetch, FormData, Option: class {}, L, window: { L },
        document: { querySelector: () => root, getElementById: element, createElement: () => ({ setAttribute() {} }) } });
    await tick();
    return { element, map, marker, pins, point, requests };
}

test('la selección manual solo guarda las conexiones elegidas y exige recalcular tras un cambio', async () => {
    const { element, map, point, pins, requests } = await setup('manual');
    element('operation-worker').value = '8';
    element('select-start').click();
    map.click({ latlng: point });
    await element('confirm-start').click();
    const calculate = element('calculate-assignment');
    const save = element('save-assignment');
    const preview = async () => {
        element('assignment-form').submit({ preventDefault() {} });
        await tick();
    };
    assert.equal(pins.length, 3);
    assert.equal(calculate.disabled, true);
    pins[2].click();
    pins[0].click();
    assert.equal(calculate.disabled, false);
    await preview();
    assert.deepEqual(requests[0].destinationIds, [3, 1]);
    assert.equal(save.disabled, false);
    pins[0].click();
    assert.equal(save.disabled, true);
    assert.match(element('destination-summary').textContent, /^1 de 50/);
    element('clear-destinations').click();
    assert.equal(calculate.disabled, true);
    pins[1].click();
    await preview();
    await save.click();
    assert.deepEqual(requests[2].destinationIds, [2]);
    assert.equal(requests[2].preview, 'ruta');
    assert.equal(requests[2].count, 1);
    assert.equal(save.disabled, true);
});

test('la vista previa parcial habilita Guardar solo para las paradas revisadas', async () => {
    const { element, map, marker, point, requests } = await setup('auto');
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
